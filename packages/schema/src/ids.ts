import { nanoid } from 'nanoid';
import type { Id } from './types';

export const newId = (): Id => nanoid(12);
