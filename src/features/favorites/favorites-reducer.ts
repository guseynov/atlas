import type { FavoriteEvent } from "@/lib/api/event-schemas";
import { readSelection, writeSelection } from "@/lib/selection-storage";

export const FAVORITES_STORAGE_KEY = "eonet-explorer:favorites";

export type FavoritesState = {
  items: FavoriteEvent[];
  hasHydrated: boolean;
};

export type FavoritesAction =
  | { type: "hydrate"; payload: FavoriteEvent[] }
  | { type: "toggle"; payload: FavoriteEvent }
  | { type: "remove"; payload: string };

export const initialFavoritesState: FavoritesState = {
  items: [],
  hasHydrated: false,
};

export function favoritesReducer(
  state: FavoritesState,
  action: FavoritesAction,
): FavoritesState {
  switch (action.type) {
    case "hydrate":
      return {
        items: action.payload,
        hasHydrated: true,
      };
    case "toggle": {
      const exists = state.items.some((item) => item.id === action.payload.id);
      const nextItems = exists
        ? state.items.filter((item) => item.id !== action.payload.id)
        : [action.payload, ...state.items];

      return {
        ...state,
        items: nextItems,
      };
    }
    case "remove":
      return {
        ...state,
        items: state.items.filter((item) => item.id !== action.payload),
      };
    default:
      return state;
  }
}

export function readFavoritesFromStorage() {
  return readSelection(FAVORITES_STORAGE_KEY);
}

export function writeFavoritesToStorage(items: FavoriteEvent[]) {
  writeSelection(FAVORITES_STORAGE_KEY, items);
}
