import './style.css';
import { ReadingApp } from './app/ReadingApp';

const canvasContainer = document.getElementById('canvas-container');
const uiRoot = document.getElementById('ui-root');

if (canvasContainer && uiRoot) {
  new ReadingApp(canvasContainer, uiRoot);
}
