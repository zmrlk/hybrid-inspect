export function caseLink(id: string, path: 'case' | 'claim' = 'case') {
  const url = new URL(location.href);
  url.searchParams.set('case', id);
  url.hash = '/network/' + path;
  return url.href;
}

export function openCase(open: (id: string) => void, event: MouseEvent, id: string, path: 'case' | 'claim' = 'case') {
  if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  open(id);
  location.hash = '/network/' + path;
}
