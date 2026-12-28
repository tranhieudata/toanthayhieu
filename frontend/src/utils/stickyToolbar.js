/** The scrolling box around an element; null means the page itself scrolls. */
function scrollerOf(element) {
  for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(box).overflowY)) return box;
  }
  return null;
}

/** Keeps the editor's toolbar in view while its text scrolls, and the caret out from under it. */
export function stickToolbar(quill) {
  const bar = quill.getModule('toolbar').container, scroller = scrollerOf(bar);
  // Sticky offsets start inside the scroller's padding; on a plain page the site's own bar is on top.
  const place = () => {
    const nav = document.querySelector('.student-topbar');
    bar.style.top = `${scroller ? -parseFloat(getComputedStyle(scroller).paddingTop) : nav?.offsetHeight || 0}px`;
  };
  const showCaret = () => {
    const range = quill.getSelection();
    if (!range || range.length) return;
    const caret = quill.getBounds(range.index), edge = bar.getBoundingClientRect();
    const top = quill.container.getBoundingClientRect().top + caret.top;
    if (top < edge.bottom && top + caret.height > edge.top - 40) (scroller || window).scrollBy(0, top - edge.bottom - 8);
  };
  place();
  const watcher = new ResizeObserver(place);
  watcher.observe(scroller || document.querySelector('.student-topbar') || document.body);
  window.addEventListener('resize', place);
  quill.root.addEventListener('keyup', showCaret);
  return () => {
    watcher.disconnect();
    window.removeEventListener('resize', place);
    quill.root.removeEventListener('keyup', showCaret);
  };
}
