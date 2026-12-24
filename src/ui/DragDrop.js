let dragState = null;

export function startDrag(e, payload) {
  dragState = payload;
  e.dataTransfer?.setData('text/plain', String(payload.cardId));
  e.dataTransfer.effectAllowed = 'move';
  const el = e.currentTarget;
  el.classList.add('dragging');
}

export function endDrag(e) {
  e.currentTarget?.classList?.remove('dragging');
  dragState = null;
}

export function getDragState() {
  return dragState;
}

export function allowDrop(e) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
}

export function markOver(el, on) {
  el.classList.toggle('drag-over', on);
}
