/**
 * Bind the serialized wire document to a single mounted download link.
 * A React 19 callback ref runs the cleanup on replacement and unmount.
 * The server never receives a URL, payload or file name.
 */
export function bindPaperFile(link: HTMLAnchorElement | null, contents: string, kind: 'application/json'|'text/csv'='application/json') {
  if (!link) return;
  const url = URL.createObjectURL(new Blob([contents], { type: kind+';charset=utf-8' }));
  link.href = url;
  return () => {
    if (link.getAttribute('href') === url) link.removeAttribute('href');
    URL.revokeObjectURL(url);
  };
}
