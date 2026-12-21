import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from 'drizzle-orm/pg-core';

export const artists = pgTable(
  'artists',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    normalizedName: text('normalized_name').notNull(),
    musicbrainzArtistId: uuid('musicbrainz_artist_id').unique(),
    spotifyArtistId: text('spotify_artist_id').unique(),
    country: text('country'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_artists_normalized_name').on(table.normalizedName)]
);

export const albums = pgTable(
  'albums',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    title: text('title').notNull(),
    artistId: uuid('artist_id')
      .notNull()
      .references(() => artists.id, { onDelete: 'cascade' }),
    releaseYear: smallint('release_year'),
    artworkUrl: text('artwork_url'),
    musicbrainzReleaseId: uuid('musicbrainz_release_id').unique(),
    spotifyAlbumId: text('spotify_album_id').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_albums_artist_id').on(table.artistId)]
);

export const tracks = pgTable(
  'tracks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    title: text('title').notNull(),
    normalizedTitle: text('normalized_title').notNull(),
    versionTag: text('version_tag').default('original').notNull(),
    artistId: uuid('artist_id')
      .notNull()
      .references(() => artists.id, { onDelete: 'cascade' }),
    albumId: uuid('album_id').references(() => albums.id, { onDelete: 'set null' }),
    isrc: text('isrc').unique(),
    musicbrainzRecordingId: uuid('musicbrainz_recording_id').unique(),
    spotifyTrackId: text('spotify_track_id').unique(),
    spotifyUrl: text('spotify_url'),
    durationMs: integer('duration_ms'),
    releaseYear: smallint('release_year'),
    language: text('language'),
    isCatalogueActive: boolean('is_catalogue_active').default(true).notNull(),
    dataLicense: text('data_license').default('metadata-only').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_tracks_normalized_title').on(table.normalizedTitle),
    index('idx_tracks_artist_id').on(table.artistId),
  ]
);

export const modelVersions = pgTable(
  'model_versions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    name: text('name').notNull(),
    version: text('version').notNull(),
    kind: text('kind').notNull(),
    licenseScope: text('license_scope').default('commercial_ok').notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_model_versions_name_version').on(table.name, table.version)]
);

export const songFeatures = pgTable(
  'song_features',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    trackId: uuid('track_id')
      .notNull()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    modelVersionId: uuid('model_version_id')
      .notNull()
      .references(() => modelVersions.id, { onDelete: 'restrict' }),
    source: text('source').notNull(),
    labelStatus: text('label_status').notNull(),
    confidence: real('confidence').notNull(),
    tempoBpm: real('tempo_bpm'),
    energy: real('energy'),
    acousticness: real('acousticness'),
    instrumentalness: real('instrumentalness'),
    danceability: real('danceability'),
    loudnessDb: real('loudness_db'),
    rhythmicRegularity: real('rhythmic_regularity'),
    musicalComplexity: real('musical_complexity'),
    vocalIntimacy: real('vocal_intimacy'),
    timbreBrightness: real('timbre_brightness'),
    instrumentationJson: jsonb('instrumentation_json'),
    musicMellow: real('music_mellow'),
    musicUnpretentious: real('music_unpretentious'),
    musicSophisticated: real('music_sophisticated'),
    musicIntense: real('music_intense'),
    musicContemporary: real('music_contemporary'),
    valence: real('valence'),
    arousal: real('arousal'),
    gemsWonder: real('gems_wonder'),
    gemsTranscendence: real('gems_transcendence'),
    gemsTenderness: real('gems_tenderness'),
    gemsNostalgia: real('gems_nostalgia'),
    gemsPeacefulness: real('gems_peacefulness'),
    gemsPower: real('gems_power'),
    gemsJoyfulActivation: real('gems_joyful_activation'),
    gemsTension: real('gems_tension'),
    gemsSadness: real('gems_sadness'),
    emotionVector: vector('emotion_vector', { dimensions: 11 }),
    musicalVector: vector('musical_vector', { dimensions: 16 }),
    audioEmbedding: vector('audio_embedding', { dimensions: 512 }),
    lyricalVector: vector('lyrical_vector', { dimensions: 384 }),
    computedAt: timestamp('computed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_song_features_track_model').on(table.trackId, table.modelVersionId),
    index('idx_song_features_track_id').on(table.trackId),
    index('idx_song_features_sadness').on(table.gemsSadness),
    index('idx_song_features_va').on(table.valence, table.arousal),
    index('idx_song_features_tempo').on(table.tempoBpm),
  ]
);

export const songTags = pgTable(
  'song_tags',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    trackId: uuid('track_id')
      .notNull()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    tag: text('tag').notNull(),
    category: text('category').notNull(),
    weight: real('weight').notNull(),
    source: text('source').notNull(),
    licenseScope: text('license_scope').default('commercial_ok').notNull(),
  },
  (table) => [
    uniqueIndex('uq_song_tags_composite').on(table.trackId, table.tag, table.category, table.source),
    index('idx_song_tags_track_id').on(table.trackId),
    index('idx_song_tags_tag').on(table.tag),
  ]
);

export const externalMetadataCache = pgTable(
  'external_metadata_cache',
  {
    cacheKey: text('cache_key').primaryKey(),
    provider: text('provider').notNull(),
    payload: jsonb('payload').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('idx_external_cache_expires').on(table.expiresAt)]
);

export const recommendationRuns = pgTable(
  'recommendation_runs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    status: text('status').default('completed').notNull(),
    aiProvider: text('ai_provider'),
    aiModel: text('ai_model'),
    modelVersion: text('model_version'),
    inferenceBackend: text('inference_backend'),
    fallbackTriggered: boolean('fallback_triggered').default(false).notNull(),
    algorithmVersion: text('algorithm_version').notNull(),
    catalogueVersion: text('catalogue_version').default('two-layer-v1').notNull(),
    listeningMode: text('listening_mode'),
    moodRegulationMode: text('mood_regulation_mode'),
    referenceResolved: boolean('reference_resolved').default(false).notNull(),
    promptConsented: boolean('prompt_consented').default(false).notNull(),
    promptPreview: text('prompt_preview'),
    candidateCount: integer('candidate_count').default(0).notNull(),
    resultCount: integer('result_count').default(0).notNull(),
    playlistStatus: text('playlist_status').default('fallback_links').notNull(),
    latencyMs: integer('latency_ms').default(0).notNull(),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    warningCount: integer('warning_count').default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_rec_runs_created_at').on(table.createdAt),
    index('idx_rec_runs_algo_version').on(table.algorithmVersion),
    index('idx_rec_runs_ai_model').on(table.aiModel),
    index('idx_rec_runs_status').on(table.status),
    index('idx_rec_runs_backend').on(table.inferenceBackend),
    index('idx_rec_runs_listening_mode').on(table.listeningMode),
  ]
);

export const recommendationTraces = pgTable(
  'recommendation_traces',
  {
    runId: uuid('run_id')
      .primaryKey()
      .references(() => recommendationRuns.id, { onDelete: 'cascade' }),
    traceSchemaVersion: text('trace_schema_version').default('1.0').notNull(),
    rawPrompt: text('raw_prompt'),
    promptExpiresAt: timestamp('prompt_expires_at', { withTimezone: true }),
    traceExpiresAt: timestamp('trace_expires_at', { withTimezone: true }).notNull(),
    requestPayloadJson: jsonb('request_payload_json').notNull(),
    browserAiJson: jsonb('browser_ai_json').notNull(),
    engineInputJson: jsonb('engine_input_json').notNull(),
    playlistResultJson: jsonb('playlist_result_json').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_rec_traces_created_at').on(table.createdAt),
    index('idx_rec_traces_trace_expires').on(table.traceExpiresAt),
  ]
);

export const recommendationCandidates = pgTable(
  'recommendation_candidates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    runId: uuid('run_id')
      .notNull()
      .references(() => recommendationRuns.id, { onDelete: 'cascade' }),
    trackId: uuid('track_id'),
    mbid: uuid('mbid'),
    title: text('title').notNull(),
    artist: text('artist').notNull(),
    dataSource: text('data_source').notNull(),
    enrichmentLevel: text('enrichment_level').notNull(),
    featureConfidence: real('feature_confidence').default(0.5).notNull(),
    retrievalChannel: text('retrieval_channel').notNull(),
    retrievalRank: integer('retrieval_rank').notNull(),
    initialRank: integer('initial_rank'),
    rerankedRank: integer('reranked_rank'),
    finalPosition: integer('final_position'),
    selected: boolean('selected').default(false).notNull(),
    rejectionReason: text('rejection_reason'),
    emotionalSimilarity: real('emotional_similarity'),
    musicalSimilarity: real('musical_similarity'),
    genreSimilarity: real('genre_similarity'),
    languageRegionMatch: real('language_region_match'),
    eraMatch: real('era_match'),
    lyricalSimilarity: real('lyrical_similarity'),
    hardConstraintPassed: boolean('hard_constraint_passed').default(true).notNull(),
    softPenalty: real('soft_penalty').default(0).notNull(),
    missingFeatureCount: integer('missing_feature_count').default(0).notNull(),
    discoveryContribution: real('discovery_contribution').default(0).notNull(),
    finalScore: real('final_score'),
    scoringBreakdownJson: jsonb('scoring_breakdown_json'),
    diversityDecision: text('diversity_decision'),
    sequencingDecision: text('sequencing_decision'),
    selectionReason: text('selection_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_rec_candidates_run_id').on(table.runId),
    index('idx_rec_candidates_track_id').on(table.trackId),
    index('idx_rec_candidates_selected').on(table.runId, table.selected),
  ]
);

export const recommendationResults = pgTable(
  'recommendation_results',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    runId: uuid('run_id')
      .notNull()
      .references(() => recommendationRuns.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    trackId: uuid('track_id'),
    musicbrainzRecordingId: uuid('musicbrainz_recording_id'),
    isrc: text('isrc'),
    spotifyTrackId: text('spotify_track_id'),
    title: text('title').notNull(),
    artist: text('artist').notNull(),
    album: text('album').default('').notNull(),
    releaseYear: smallint('release_year'),
    tempoBpm: real('tempo_bpm'),
    score: real('score').notNull(),
    featureConfidence: real('feature_confidence').default(0.5).notNull(),
    selectionReason: text('selection_reason').notNull(),
    transitionNote: text('transition_note').default('').notNull(),
    spotifySearchUrl: text('spotify_search_url').notNull(),
    dataLicense: text('data_license').default('unknown').notNull(),
    labelStatus: text('label_status').default('machine').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_rec_results_run_pos').on(table.runId, table.position),
    index('idx_rec_results_run_id').on(table.runId),
    index('idx_rec_results_track_id').on(table.trackId),
  ]
);

export const recommendationFeedback = pgTable(
  'recommendation_feedback',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    runId: uuid('run_id')
      .notNull()
      .unique()
      .references(() => recommendationRuns.id, { onDelete: 'cascade' }),
    thumbs: text('thumbs'),
    rating: smallint('rating'),
    comment: text('comment'),
    commentRedacted: boolean('comment_redacted').default(false).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_rec_feedback_run_id').on(table.runId),
    index('idx_rec_feedback_rating').on(table.rating),
    index('idx_rec_feedback_thumbs').on(table.thumbs),
    index('idx_rec_feedback_created_at').on(table.createdAt),
  ]
);

export const recommendationEvents = pgTable(
  'recommendation_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    runId: uuid('run_id')
      .notNull()
      .references(() => recommendationRuns.id, { onDelete: 'cascade' }),
    stage: text('stage').notNull(),
    level: text('level').notNull(),
    code: text('code').notNull(),
    message: text('message').notNull(),
    detailsJson: jsonb('details_json'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_rec_events_run_id').on(table.runId),
    index('idx_rec_events_level_created').on(table.level, table.createdAt),
  ]
);

export const adminAuditLogs = pgTable(
  'admin_audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    adminUserId: uuid('admin_user_id').notNull(),
    adminEmail: text('admin_email').notNull(),
    action: text('action').notNull(),
    targetId: text('target_id'),
    metadataJson: jsonb('metadata_json'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_admin_audit_created_at').on(table.createdAt),
    index('idx_admin_audit_action').on(table.action, table.createdAt),
  ]
);

/**
 * Application-owned connected music accounts (Spotify now; Apple Music / YouTube future).
 * `user_id` references Neon Managed Better Auth's `neon_auth.user(id)` without modifying `neon_auth`.
 */
export const connectedMusicAccounts = pgTable(
  'connected_music_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').notNull(),
    provider: text('provider').notNull(),
    providerUserId: text('provider_user_id').notNull(),
    providerDisplayName: text('provider_display_name'),
    providerEmail: text('provider_email'),
    accessTokenEncrypted: text('access_token_encrypted').notNull(),
    refreshTokenEncrypted: text('refresh_token_encrypted'),
    tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true }),
    scopes: text('scopes').array().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_connected_music_provider_user').on(table.provider, table.providerUserId),
    uniqueIndex('uq_connected_music_owner_provider').on(table.userId, table.provider),
    index('idx_connected_music_user_id').on(table.userId),
  ]
);

/**
 * Layer A: Global CC0 Music Metadata & Tag Index (MusicBrainz + ListenBrainz).
 */
export const globalRecordings = pgTable(
  'global_recordings',
  {
    mbid: uuid('mbid').primaryKey(),
    title: text('title').notNull(),
    normalizedTitle: text('normalized_title').notNull(),
    artistMbid: uuid('artist_mbid'),
    artistName: text('artist_name').notNull(),
    normalizedArtist: text('normalized_artist').notNull(),
    artistCountry: text('artist_country'),
    language: text('language'),
    releaseYear: smallint('release_year'),
    durationMs: integer('duration_ms'),
    isrc: text('isrc'),
    tags: text('tags').array().notNull().default([]),
    listenbrainzListens: integer('listenbrainz_listens').default(0).notNull(),
    layerBTrackId: uuid('layer_b_track_id').references(() => tracks.id, { onDelete: 'set null' }),
    dataLicense: text('data_license').default('cc0-musicbrainz-listenbrainz').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_global_rec_title_artist').on(table.normalizedTitle, table.normalizedArtist),
    index('idx_global_rec_country').on(table.artistCountry),
    index('idx_global_rec_language').on(table.language),
    index('idx_global_rec_year').on(table.releaseYear),
  ]
);

export const globalSimilarRecordings = pgTable(
  'global_similar_recordings',
  {
    sourceMbid: uuid('source_mbid')
      .notNull()
      .references(() => globalRecordings.mbid, { onDelete: 'cascade' }),
    targetMbid: uuid('target_mbid')
      .notNull()
      .references(() => globalRecordings.mbid, { onDelete: 'cascade' }),
    similarity: real('similarity').notNull(),
    source: text('source').default('listenbrainz_cf').notNull(),
  },
  (table) => [index('idx_global_similar_source').on(table.sourceMbid, table.similarity)]
);

export const enrichmentQueue = pgTable('enrichment_queue', {
  mbid: uuid('mbid')
    .primaryKey()
    .references(() => globalRecordings.mbid, { onDelete: 'cascade' }),
  priority: integer('priority').default(1).notNull(),
  status: text('status').default('pending').notNull(),
  lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
