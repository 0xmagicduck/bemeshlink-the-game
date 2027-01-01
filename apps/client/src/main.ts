// Shaders without eval: the content security policy forbids it.
import 'pixi.js/unsafe-eval';
import './core/style.css';
import { boot } from './core/boot.tsx';

// In development only: the build leaves the whole branch out.
if (import.meta.env.DEV && location.pathname === '/kit') (await import('./features/c-render/kit-page.tsx')).show();
else await boot();
