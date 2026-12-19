import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import './styles/global.css';
import './styles/light.css';
import './styles/home.css';
import './styles/dark.css';
import './styles/animations.css';
import './styles/marketplace.css';
import './styles/oneclient.css';

const container = document.getElementById('root');
if (!container) throw new Error('The root element is missing.');

createRoot(container).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
);
