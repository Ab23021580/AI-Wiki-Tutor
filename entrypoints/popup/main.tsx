import React from 'react';
import ReactDOM from 'react-dom/client';
import { Popup } from './Popup';
import { PopupErrorBoundary } from './PopupErrorBoundary';
import './style.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <PopupErrorBoundary>
      <Popup />
    </PopupErrorBoundary>
  </React.StrictMode>,
);
