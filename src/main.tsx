import React from 'react';
import {createRoot} from 'react-dom/client';
import {DiaryProvider} from './lib/store';
import App from './App';
import './styles.css';
createRoot(document.getElementById('root')!).render(<React.StrictMode><DiaryProvider><App/></DiaryProvider></React.StrictMode>);
if('serviceWorker' in navigator)window.addEventListener('load',()=>{navigator.serviceWorker.register(import.meta.env.BASE_URL+'sw.js').catch(()=>{})});
