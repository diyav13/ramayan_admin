import { api } from "@/lib/api";
import { paths } from "@/lib/api/paths";
import { buildQuery } from "@/lib/api/query";
import { DEFAULT_LIMIT, DEFAULT_PAGE } from "@/lib/pagination";
import type { PaginatedResult } from "@/types/api";
import type {
  Character,
  CharacterListParams,
  CreateCharacterInput,
  UpdateCharacterInput,
} from "@/types/character";

function toListQuery(params: CharacterListParams): string {
  const all = params.all === true;
  return buildQuery({
    search: params.search,
    episodeId: params.episodeId,
    locationId: params.locationId,
    page: all ? undefined : (params.page ?? DEFAULT_PAGE),
    limit: all ? undefined : (params.limit ?? DEFAULT_LIMIT),
  });
}

export const characterService = {
  list: async (
    params: CharacterListParams = {}
  ): Promise<PaginatedResult<Character>> =>
    api.list<Character>(`${paths.characters.root}${toListQuery(params)}`),

  create: (data: CreateCharacterInput) =>
    api.post<Character>(paths.characters.root, data),

  update: (id: string, data: UpdateCharacterInput) =>
    api.patch<Character>(paths.characters.byId(id), data),

  remove: (id: string) => api.delete<null>(paths.characters.byId(id)),
};
