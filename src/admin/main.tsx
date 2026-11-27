import { createRoot } from 'react-dom/client';
import '../ui/styles.css';
import './admin.css';
import { AdminApp } from './App';

createRoot(document.getElementById('root')!).render(<AdminApp />);
