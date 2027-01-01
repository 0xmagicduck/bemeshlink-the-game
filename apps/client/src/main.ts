// Shaders without eval: the content security policy forbids it.
import 'pixi.js/unsafe-eval';
import './core/style.css';
import { boot } from './core/boot.tsx';

await boot();
