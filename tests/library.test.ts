import { MemoryLibrary } from '../src/lib/library';
import { librarySuite } from './library-suite';

librarySuite('MemoryLibrary', async () => new MemoryLibrary());
