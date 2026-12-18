/**
 * Shared API path segments — keep endpoint strings in one place.
 * Client calls go to `/api/...` (Next.js BFF), which proxies to the backend.
 */
export const paths = {
  chapters: {
    root: "/chapters",
    adminAll: "/chapters/admin/allchapters",
    byId: (id: string) => `/chapters/${id}`,
    thumbnailUploadUrl: "/chapters/thumbnail/upload-url",
    /** Same-origin BFF — presign + S3 PUT on server (avoids bucket CORS). */
    thumbnailUpload: "/chapters/thumbnail/upload",
  },
  episodes: {
    root: "/episodes",
    adminListing: "/episodes/admin/listing",
    adminByChapter: "/episodes/admin/bychapter",
    byId: (id: string) => `/episodes/${id}`,
    thumbnailUploadUrl: "/episodes/thumbnail/upload-url",
    /** Same-origin BFF — presign + S3 PUT on server (avoids bucket CORS). */
    thumbnailUpload: "/episodes/thumbnail/upload",
    /** Episode-scoped multipart video lifecycle (browser → S3 directly for parts). */
    videoMultipart: {
      initiate: (episodeId: string) =>
        `/episodes/${episodeId}/video/multipart/initiate`,
      signPart: (episodeId: string) =>
        `/episodes/${episodeId}/video/multipart/sign-part`,
      complete: (episodeId: string) =>
        `/episodes/${episodeId}/video/multipart/complete`,
      abort: (episodeId: string) =>
        `/episodes/${episodeId}/video/multipart/abort`,
    },
    videoStatus: (episodeId: string) => `/episodes/${episodeId}/video/status`,
  },
  uploads: {
    thumbnail: "/uploads/thumbnail",
    video: "/uploads/video",
    // quizImage: "/uploads/quiz-image", // temporarily disabled for image-sequence
  },
  admin: {
    stats: "/admin/stats",
  },
  users: {
    adminAll: "/users/admin/all",
    byId: (id: string) => `/users/${id}`,
  },
  characters: {
    root: "/characters",
    byId: (id: string) => `/characters/${id}`,
    /** Per-character relationship map: GET, POST create, PUT update, DELETE reset. */
    relationships: (id: string) => `/characters/${id}/relationships`,
    /** Persists only main character map descriptions. */
    relationshipFocus: (id: string) => `/characters/${id}/relationships/focus`,
    /** Adds a single relationship connection (family or allies/enemies). */
    relationshipTies: (id: string) => `/characters/${id}/relationships/ties`,
    /** Updates or deletes a single relationship connection. */
    relationshipTieById: (id: string, tieId: string) =>
      `/characters/${id}/relationships/ties/${tieId}`,
    /** Updates node offsets and/or connector arrow curve bias. */
    relationshipLayout: (id: string) => `/characters/${id}/relationships/layout`,
  },
  locations: {
    root: "/locations",
    byId: (id: string) => `/locations/${id}`,
  },
  storyMap: {
    root: "/story-map",
  },
  events: {
    root: "/events",
    byId: (id: string) => `/events/${id}`,
  },
  quizInstructions: {
    root: "/quiz-instructions",
    byId: (id: string) => `/quiz-instructions/${id}`,
  },
  avatars: {
    root: "/avatars",
    byId: (id: string) => `/avatars/${id}`,
  },
  quizzes: {
    root: "/quizzes",
    /** Quizzes + chapter/episode catalogs in one admin call. */
    adminListing: "/quizzes/admin/listing",
    byId: (id: string) => `/quizzes/${id}`,
    /** Same-origin BFF — presign + S3 PUT on server (avoids bucket CORS). */
    imageUpload: "/quizzes/image/upload",
  },
} as const;
