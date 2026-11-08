"use client";
export default function EditorGuidesError({ retry }: { retry: () => void }) {
  return <section className="state-panel" role="alert"><h1>Couldn’t load guides</h1><p>Guide data is unavailable. Please try again.</p><button className="button" type="button" onClick={retry}>Try again</button></section>;
}
