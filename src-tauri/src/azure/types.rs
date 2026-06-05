/// Serde types for the Azure Speech pronunciation-assessment REST response.
///
/// The short-audio REST endpoint (`format=detailed`) returns the pronunciation
/// scores FLAT on each NBest item and FLAT on each word — NOT nested under a
/// `PronunciationAssessment` object (that nesting is the SDK result shape).
/// Azure uses PascalCase JSON, so every field uses `#[serde(rename = "...")]`.
use serde::Deserialize;

#[derive(Debug, Deserialize)]
pub struct AzureResponse {
    #[serde(rename = "RecognitionStatus")]
    pub recognition_status: String,

    #[serde(rename = "DisplayText")]
    pub display_text: Option<String>,

    #[serde(rename = "NBest")]
    pub n_best: Option<Vec<NBestItem>>,
}

#[derive(Debug, Deserialize)]
pub struct NBestItem {
    #[serde(rename = "Display")]
    pub display: Option<String>,

    // Utterance-level scores, returned flat on the NBest item.
    #[serde(rename = "AccuracyScore")]
    pub accuracy_score: Option<f64>,

    #[serde(rename = "FluencyScore")]
    pub fluency_score: Option<f64>,

    /// Absent in some unscripted responses.
    #[serde(rename = "CompletenessScore")]
    pub completeness_score: Option<f64>,

    /// Absent for ja-JP (prosody is en-US only).
    #[serde(rename = "ProsodyScore")]
    pub prosody_score: Option<f64>,

    #[serde(rename = "PronScore")]
    pub pron_score: Option<f64>,

    #[serde(rename = "Words")]
    pub words: Option<Vec<WordItem>>,
}

#[derive(Debug, Deserialize)]
pub struct WordItem {
    #[serde(rename = "Word")]
    pub word: String,

    // Word-level score + error type, returned flat on the word.
    #[serde(rename = "AccuracyScore")]
    pub accuracy_score: Option<f64>,

    #[serde(rename = "ErrorType")]
    pub error_type: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    /// en-US response: includes ProsodyScore and CompletenessScore (flat).
    const EN_US_JSON: &str = r#"{
        "RecognitionStatus": "Success",
        "DisplayText": "Hello world.",
        "NBest": [{
            "Display": "Hello world.",
            "AccuracyScore": 92.0,
            "FluencyScore": 88.0,
            "CompletenessScore": 95.0,
            "ProsodyScore": 80.0,
            "PronScore": 89.5,
            "Words": [
                { "Word": "Hello", "AccuracyScore": 91.0, "ErrorType": "None" },
                { "Word": "world", "AccuracyScore": 93.0, "ErrorType": "None" }
            ]
        }]
    }"#;

    /// ja-JP response: ProsodyScore and CompletenessScore are absent.
    const JA_JP_JSON: &str = r#"{
        "RecognitionStatus": "Success",
        "DisplayText": "こんにちは。",
        "NBest": [{
            "Display": "こんにちは。",
            "AccuracyScore": 78.0,
            "FluencyScore": 72.0,
            "PronScore": 75.0,
            "Words": [
                { "Word": "こんにちは", "AccuracyScore": 78.0, "ErrorType": "None" }
            ]
        }]
    }"#;

    #[test]
    fn parse_en_us_with_prosody_and_completeness() {
        let resp: AzureResponse = serde_json::from_str(EN_US_JSON).unwrap();
        assert_eq!(resp.recognition_status, "Success");
        let nbest = resp.n_best.unwrap();
        assert!((nbest[0].accuracy_score.unwrap() - 92.0).abs() < 1e-6);
        assert_eq!(nbest[0].completeness_score, Some(95.0));
        assert_eq!(nbest[0].prosody_score, Some(80.0));
        assert!((nbest[0].pron_score.unwrap() - 89.5).abs() < 1e-6);
        let words = nbest[0].words.as_ref().unwrap();
        assert_eq!(words.len(), 2);
        assert_eq!(words[0].word, "Hello");
        assert_eq!(words[0].error_type.as_deref(), Some("None"));
    }

    #[test]
    fn parse_ja_jp_prosody_and_completeness_are_none() {
        let resp: AzureResponse = serde_json::from_str(JA_JP_JSON).unwrap();
        let nbest = resp.n_best.unwrap();
        assert!(nbest[0].prosody_score.is_none(), "prosody should be None for ja-JP");
        assert!(
            nbest[0].completeness_score.is_none(),
            "completeness should be None for ja-JP"
        );
        assert!((nbest[0].pron_score.unwrap() - 75.0).abs() < 1e-6);
    }
}
