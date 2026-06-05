/// LLM module — shells out to the local Claude CLI for text generation.
/// Azure pronunciation assessment is handled separately in `crate::azure`.
pub mod client;
/// Grammar coaching used by free-speech scoring (`score_free`).
pub mod feedback;
pub mod roleplay;
pub mod topic;

pub use feedback::evaluate_text;
pub use roleplay::{open as roleplay_open, reply as roleplay_reply};
pub use topic::{generate_free_topic, generate_topic};
