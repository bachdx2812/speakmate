pub mod recorder;
pub mod wav;

pub use recorder::{probe_microphone, start, stop};
// `RecorderState` is referenced via `recorder::RecorderState` (managed in lib.rs).
