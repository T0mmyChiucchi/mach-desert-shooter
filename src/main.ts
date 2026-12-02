import './ui/styles/hud.css';
import { GameContainer } from './composition/GameContainer.ts';

const mountEl = document.getElementById('app');
if (mountEl === null) {
  throw new Error('Missing #app mount element.');
}

const game = new GameContainer(mountEl);
game.start();

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    game.dispose();
  });
}
