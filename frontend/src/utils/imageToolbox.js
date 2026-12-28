/** Where the toolbox goes: above the picture, else below it, else inside its visible part. `page.top` is the lower edge of the editor's toolbar. */
export function fitToolbox(pic, bar, page, screen, gap = 12) {
  const left = Math.max(page.left, Math.min(pic.left + pic.width / 2 - bar.width / 2, page.right - bar.width));
  const above = pic.top - bar.height - gap, floor = Math.max(8, page.top);
  if (above >= floor) return { left, top: above };
  if (pic.bottom + gap + bar.height <= screen - 8 && pic.bottom > floor) return { left, top: pic.bottom + gap };
  return { left, top: Math.max(pic.top + 8, Math.min(floor + 8, pic.bottom - bar.height - 8)) };
}

/** A centred picture grows on both sides, so its corner has to move half as far. */
export function resizedWidth({ side, width, max }, dx, align) {
  return Math.round(Math.min(Math.max(width + dx * side * (align === 'center' ? 2 : 1), 32), Math.max(max, 32)));
}
