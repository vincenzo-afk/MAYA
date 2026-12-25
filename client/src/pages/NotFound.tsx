import { useLocation } from "wouter";

export default function NotFound() {
  const [, setLocation] = useLocation();
  return <main className="maya-empty-conversation" style={{ minHeight: "100dvh" }}>
    <h2>This page doesn’t exist</h2>
    <p>The link may be old or mistyped.</p>
    <button className="maya-primary-button" onClick={() => setLocation("/")}>Back to Maya</button>
  </main>;
}
