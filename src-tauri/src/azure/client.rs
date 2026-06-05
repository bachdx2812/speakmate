/// Azure Speech REST pronunciation-assessment client.
/// Base URL is injectable so tests can point at a wiremock server.
use crate::error::{AppError, AppResult};
use crate::models::{PronScores, WordScore};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use reqwest::Client;

use super::types::AzureResponse;

/// Default base URL for the Azure Speech REST endpoint (region substituted at call time).
pub const DEFAULT_BASE_URL: &str = "https://{region}.stt.speech.microsoft.com";

/// Run a pronunciation assessment.
///
/// * `base_url` – Override for testing; production callers pass `DEFAULT_BASE_URL`.
///   The literal `{region}` placeholder is replaced with `region` before use.
/// * `reference_text` – When non-empty, runs a SCRIPTED assessment (the learner
///   reads this exact sentence). Scripted mode uses the reference for far more
///   accurate recognition + scoring than unscripted free speech.
pub async fn assess_pronunciation(
    base_url: &str,
    region: &str,
    language: &str,
    azure_key: &str,
    reference_text: &str,
    wav_bytes: &[u8],
) -> AppResult<(String, PronScores)> {
    let url = format!(
        "{}/speech/recognition/conversation/cognitiveservices/v1?language={}&format=detailed",
        base_url.replace("{region}", region),
        language,
    );

    // Build the assessment config (serde escapes the reference text safely).
    let config = if reference_text.trim().is_empty() {
        serde_json::json!({
            "GradingSystem": "HundredMark",
            "Granularity": "Word",
            "Dimension": "Comprehensive",
            "EnableProsodyAssessment": true
        })
    } else {
        serde_json::json!({
            "ReferenceText": reference_text,
            "GradingSystem": "HundredMark",
            "Granularity": "Word",
            "Dimension": "Comprehensive",
            "EnableProsodyAssessment": true,
            "EnableMiscue": true
        })
    };
    let assessment_b64 = STANDARD.encode(config.to_string().as_bytes());

    let client = Client::new();
    let response = client
        .post(&url)
        .header("Ocp-Apim-Subscription-Key", azure_key)
        .header(
            "Content-Type",
            "audio/wav; codecs=audio/pcm; samplerate=16000",
        )
        .header("Accept", "application/json")
        .header("Pronunciation-Assessment", assessment_b64)
        .body(wav_bytes.to_vec())
        .send()
        .await
        .map_err(|e| AppError::Azure(format!("request failed: {e}")))?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        return Err(AppError::Azure(format!(
            "HTTP {status}: {body}"
        )));
    }

    let azure_resp: AzureResponse = response
        .json()
        .await
        .map_err(|e| AppError::Azure(format!("parse response: {e}")))?;

    map_response(azure_resp)
}

/// Map the Azure response structure to our domain models.
fn map_response(resp: AzureResponse) -> AppResult<(String, PronScores)> {
    if resp.recognition_status != "Success" {
        return Err(AppError::Azure(
            "no speech recognized, try again".to_string(),
        ));
    }

    let n_best = resp
        .n_best
        .as_ref()
        .and_then(|v| v.first())
        .ok_or_else(|| AppError::Azure("no speech recognized, try again".to_string()))?;

    // Scores are returned flat on the NBest item. A present PronScore means the
    // assessment actually ran (vs. plain recognition).
    let pronunciation = n_best.pron_score.ok_or_else(|| {
        AppError::Azure("pronunciation assessment missing in response".to_string())
    })?;

    let transcript = resp
        .display_text
        .clone()
        .or_else(|| n_best.display.clone())
        .unwrap_or_default();

    let words: Vec<WordScore> = n_best
        .words
        .as_deref()
        .unwrap_or(&[])
        .iter()
        .map(|w| WordScore {
            word: w.word.clone(),
            accuracy: w.accuracy_score.unwrap_or(0.0),
            error_type: w.error_type.clone().unwrap_or_else(|| "None".to_string()),
        })
        .collect();

    let pron = PronScores {
        accuracy: n_best.accuracy_score.unwrap_or(0.0),
        fluency: n_best.fluency_score.unwrap_or(0.0),
        completeness: n_best.completeness_score,
        prosody: n_best.prosody_score,
        pronunciation,
        words,
    };

    Ok((transcript, pron))
}

#[cfg(test)]
mod tests {
    use super::*;
    use wiremock::matchers::{header, method, path_regex};
    use wiremock::{Mock, MockServer, ResponseTemplate};

    fn sample_azure_response() -> serde_json::Value {
        serde_json::json!({
            "RecognitionStatus": "Success",
            "DisplayText": "Hello world.",
            "NBest": [{
                "Display": "Hello world.",
                "AccuracyScore": 90.0,
                "FluencyScore": 85.0,
                "CompletenessScore": 92.0,
                "ProsodyScore": 78.0,
                "PronScore": 87.5,
                "Words": [{
                    "Word": "Hello",
                    "AccuracyScore": 91.0,
                    "ErrorType": "None"
                }]
            }]
        })
    }

    #[tokio::test]
    async fn successful_assessment_maps_fields() {
        let server = MockServer::start().await;

        Mock::given(method("POST"))
            .and(path_regex(r".*recognition.*"))
            .and(header("Ocp-Apim-Subscription-Key", "test-key"))
            .respond_with(ResponseTemplate::new(200).set_body_json(sample_azure_response()))
            .mount(&server)
            .await;

        let wav = vec![0u8; 44]; // minimal dummy bytes
        let result = assess_pronunciation(
            &server.uri(),
            "eastus",
            "en-US",
            "test-key",
            "Hello world.",
            &wav,
        )
        .await;

        let (transcript, pron) = result.expect("should succeed");
        assert_eq!(transcript, "Hello world.");
        assert!((pron.accuracy - 90.0).abs() < 1e-6);
        assert_eq!(pron.completeness, Some(92.0));
        assert_eq!(pron.prosody, Some(78.0));
        assert_eq!(pron.words.len(), 1);
        assert_eq!(pron.words[0].word, "Hello");
    }

    #[tokio::test]
    async fn recognition_failure_returns_error() {
        let server = MockServer::start().await;

        Mock::given(method("POST"))
            .and(path_regex(r".*recognition.*"))
            .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
                "RecognitionStatus": "NoMatch",
                "DisplayText": "",
                "NBest": []
            })))
            .mount(&server)
            .await;

        let result =
            assess_pronunciation(&server.uri(), "eastus", "en-US", "key", "", &[]).await;
        assert!(result.is_err());
        let err = result.unwrap_err().to_string();
        assert!(err.contains("no speech recognized"), "unexpected error: {err}");
    }

    #[tokio::test]
    async fn http_error_propagated() {
        let server = MockServer::start().await;

        Mock::given(method("POST"))
            .and(path_regex(r".*recognition.*"))
            .respond_with(ResponseTemplate::new(401).set_body_string("Unauthorized"))
            .mount(&server)
            .await;

        let result =
            assess_pronunciation(&server.uri(), "eastus", "en-US", "bad-key", "", &[]).await;
        assert!(result.is_err());
        let err = result.unwrap_err().to_string();
        assert!(err.contains("401"), "expected 401 in error: {err}");
    }
}
