import type { Topic } from "../types";
import "./TopicCard.css";

interface TopicCardProps {
  topic: Topic;
  onHearSample?: () => void;
  sampleLoading?: boolean;
  sampleReady?: boolean;
}

export function TopicCard({
  topic,
  onHearSample,
  sampleLoading,
  sampleReady,
}: TopicCardProps) {
  return (
    <div className="topic-card">
      <div className="topic-card-label">Read this aloud</div>
      <p className="topic-card-sentence">{topic.topic}</p>
      {topic.hint && <p className="topic-card-hint">{topic.hint}</p>}
      {onHearSample && (
        <button
          className="btn btn--secondary topic-card-sample-btn"
          onClick={onHearSample}
          disabled={!!sampleLoading || !sampleReady}
          title="Hear a native model reading of the sentence"
        >
          {sampleLoading ? "Loading sample…" : "🔊 Hear sample"}
        </button>
      )}
    </div>
  );
}
