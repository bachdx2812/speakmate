/// LLM module — shells out to the local Claude CLI for text generation.
/// Azure pronunciation assessment is handled separately in `crate::azure`.
pub mod client;
// Grammar coaching — kept for the free-speech mode planned for later; read-aloud
// scoring uses Azure word scores directly, so these are currently unused.
#[allow(dead_code)]
pub mod feedback;
pub mod topic;

pub use topic::generate_topic;
// `feedback::evaluate_text` (grammar coaching) is kept for the free-speech mode
// planned for later; read-aloud scoring uses Azure word scores directly.
#[allow(unused_imports)]
pub use feedback::evaluate_text;
