export const ASSET_DRAG_MIME = 'application/x-celframe-asset';
export const GROUP_DRAG_MIME = 'application/x-celframe-group';

export function readDragId(event: DragEvent, mime: string): string | null {
  const value = event.dataTransfer?.getData(mime) || event.dataTransfer?.getData('text/plain');
  return value && value.length > 0 ? value : null;
}
