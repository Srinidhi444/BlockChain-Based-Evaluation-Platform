/**
 * Open a stored answer sheet in a new tab.
 * Sheets are stored as data: URLs, which browsers refuse to open directly,
 * so the content is converted to a blob: URL first.
 */
export function openAnswerSheet(url: string): void {
  if (!url.startsWith('data:')) {
    window.open(url, '_blank', 'noopener');
    return;
  }

  const comma = url.indexOf(',');
  const type = url.slice(5, comma).replace(';base64', '');
  const bytes = Uint8Array.from(atob(url.slice(comma + 1)), c => c.charCodeAt(0));
  const blobUrl = URL.createObjectURL(new Blob([bytes], { type }));
  window.open(blobUrl, '_blank');
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}
