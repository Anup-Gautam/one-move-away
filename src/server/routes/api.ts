import { Hono } from 'hono';
import { gameRoutes } from './game';

export const api = new Hono();

api.route('/game', gameRoutes);
