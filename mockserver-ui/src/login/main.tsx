import { getInitialTheme, applyTheme } from '../lib/appearance';
import { createRoot } from 'react-dom/client';
import Login from './Login';

applyTheme(getInitialTheme());
createRoot(document.getElementById('root')!).render(<Login />);
