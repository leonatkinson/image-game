import { mountGame } from './ui/Screens.js';
import './ui/styles.css';

export function mountImageGame(target) {
  const el = typeof target === 'string' ? document.querySelector(target) : target;
  if (!el) throw new Error('Image Game: mount target not found');
  mountGame(el);
}

// Auto-mount when a default container exists.
if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    const root = document.getElementById('image-game');
    if (root) mountImageGame(root);
  });
}
