/** Runs in the page. Lists anything off the edge of the screen, or with more in it than it can hold. */
export const findMisfits = () => {
  const bad: string[] = [];
  for (const el of document.querySelectorAll<HTMLElement>('#ui *')) {
    const r = el.getBoundingClientRect();
    if (!r.width || el.closest('.spoken') || el.closest('.squad, .bench, .around, .paper, .album, .confetti, .rules-page, .rules-tabs')) continue;
    if (r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1 || r.top < -1) bad.push(`outside: ${el.className} ${el.innerText}`);
    if (el.matches('button, .screen, .card, .col, .ties li, table') && (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2)) bad.push(`too full by ${el.scrollHeight - el.clientHeight}, ${el.scrollWidth - el.clientWidth}: ${el.className} ${el.innerText}`);
  }
  return bad;
};
