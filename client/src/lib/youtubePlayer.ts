type YouTubePlayer = {
  getCurrentTime?: () => number;
  getDuration?: () => number;
  getPlayerState?: () => number;
  getVideoData?: () => { title?: string };
};
type YouTubeApi = { Player: new (element: HTMLIFrameElement, options: { events: { onReady?: () => void; onError?: (event: { data: number }) => void } }) => YouTubePlayer };

let api: Promise<YouTubeApi> | null = null;

function loadApi() {
  api ??= new Promise<YouTubeApi>((resolve, reject) => {
    const page = window as unknown as { YT?: YouTubeApi; onYouTubeIframeAPIReady?: () => void };
    if (page.YT?.Player) { resolve(page.YT); return; }
    page.onYouTubeIframeAPIReady = () => resolve(page.YT!);
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = () => { api = null; script.remove(); reject(new Error("YouTube could not be reached.")); };
    document.head.append(script);
  });
  return api;
}

/** Follows the position and title of an embedded player. */
export async function followYouTube(iframe: HTMLIFrameElement, onError: (code: number) => void) {
  const { Player } = await loadApi();
  if (!iframe.isConnected) return null;
  const player = new Player(iframe, { events: { onError: (event) => onError(event.data) } });
  return () => ({
    at: player.getCurrentTime?.() || 0,
    duration: player.getDuration?.() || 0,
    playing: player.getPlayerState?.() === 1,
    title: player.getVideoData?.()?.title || "",
  });
}
