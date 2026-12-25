/** Index reached by an arrow, Home or End key on a grid, or null when the key is not one of those. */
export function nextBoardIndex(key: string, index: number, columns: number, total: number): number | null {
  const column = index % columns;
  switch (key) {
    case "ArrowLeft": return column > 0 ? index - 1 : index;
    case "ArrowRight": return column < columns - 1 && index + 1 < total ? index + 1 : index;
    case "ArrowUp": return index >= columns ? index - columns : index;
    case "ArrowDown": return index + columns < total ? index + columns : index;
    case "Home": return index - column;
    case "End": return Math.min(index - column + columns - 1, total - 1);
    default: return null;
  }
}

/** Direction of a swipe, or null when the movement is too short to be deliberate. */
export function swipeDirection(dx: number, dy: number, threshold = 24): "left" | "right" | "up" | "down" | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "right" : "left";
  return dy > 0 ? "down" : "up";
}
