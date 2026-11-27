import { AppMarker } from './AppMarker.js';
import { CartHold } from './CartHold.js';
import { Person } from './Person.js';
import { StockEvent } from './StockEvent.js';
import { StockLine } from './StockLine.js';

export type AppSchema = {
  Person: Person;
  AppMarker: AppMarker;
  StockLine: StockLine;
  CartHold: CartHold;
  StockEvent: StockEvent;
};

export const schema = [Person, AppMarker, StockLine, CartHold, StockEvent];
