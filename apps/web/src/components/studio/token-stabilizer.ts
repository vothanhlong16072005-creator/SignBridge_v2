export interface StabilizerConfig {
  pauseThresholdMs: number;
  releaseWindowMs: number;
  maxTokens: number;
}

export const DEFAULT_STABILIZER_CONFIG: StabilizerConfig = {
  pauseThresholdMs: 900,
  releaseWindowMs: 700,
  maxTokens: 64,
};

export interface ProvisionalToken {
  gloss: string;
  confidence: number;
  startedAtMs: number;
  lastSeenAtMs: number;
}

export interface CommittedToken {
  id: string;
  gloss: string;
  confidence: number;
  committedAtMs: number;
  source: "camera" | "manual";
}

export interface TokenStabilizerState {
  provisional: ProvisionalToken | null;
  committed: CommittedToken[];
  lastCommittedGloss: string | null;
  handsReleasedAtMs: number | null;
  releaseReadyForRepeat: boolean;
  nextId: number;
}

export const INITIAL_TOKEN_STABILIZER_STATE: TokenStabilizerState = {
  provisional: null,
  committed: [],
  lastCommittedGloss: null,
  handsReleasedAtMs: null,
  releaseReadyForRepeat: false,
  nextId: 1,
};

function normalizeGloss(raw: string): string {
  return raw.trim().replace(/\s+/g, "_").toUpperCase();
}

export function observePrediction(
  state: TokenStabilizerState,
  prediction: { gloss: string; confidence: number; timestampMs: number },
  config: StabilizerConfig = DEFAULT_STABILIZER_CONFIG,
): TokenStabilizerState {
  const gloss = normalizeGloss(prediction.gloss);
  if (!gloss) return state;
  if (state.committed.length >= config.maxTokens && !state.provisional) {
    return state;
  }

  // Suppress immediate duplicate of the last committed word until hands have been
  // released for at least releaseWindowMs.
  if (
    state.provisional === null &&
    state.lastCommittedGloss === gloss &&
    !state.releaseReadyForRepeat
  ) {
    return {
      ...state,
      handsReleasedAtMs: null,
    };
  }

  if (state.provisional && state.provisional.gloss === gloss) {
    return {
      ...state,
      provisional: {
        ...state.provisional,
        confidence: prediction.confidence,
        lastSeenAtMs: prediction.timestampMs,
      },
      handsReleasedAtMs: null,
    };
  }

  return {
    ...state,
    provisional: {
      gloss,
      confidence: prediction.confidence,
      startedAtMs: prediction.timestampMs,
      lastSeenAtMs: prediction.timestampMs,
    },
    handsReleasedAtMs: null,
    releaseReadyForRepeat: false,
  };
}

export function observePauseOrNoHands(
  state: TokenStabilizerState,
  timestampMs: number,
  config: StabilizerConfig = DEFAULT_STABILIZER_CONFIG,
): TokenStabilizerState {
  if (state.provisional) {
    const elapsedSinceLastSeen = timestampMs - state.provisional.lastSeenAtMs;
    if (elapsedSinceLastSeen < config.pauseThresholdMs) {
      return state;
    }

    if (state.committed.length >= config.maxTokens) {
      return {
        ...state,
        provisional: null,
        handsReleasedAtMs: timestampMs,
        releaseReadyForRepeat: false,
      };
    }

    const nextToken: CommittedToken = {
      id: `tok-${state.nextId}`,
      gloss: state.provisional.gloss,
      confidence: state.provisional.confidence,
      committedAtMs: timestampMs,
      source: "camera",
    };

    return {
      provisional: null,
      committed: [...state.committed, nextToken],
      lastCommittedGloss: nextToken.gloss,
      handsReleasedAtMs: timestampMs,
      releaseReadyForRepeat: false,
      nextId: state.nextId + 1,
    };
  }

  if (state.lastCommittedGloss !== null) {
    const releasedStart = state.handsReleasedAtMs ?? timestampMs;
    const elapsedRelease = timestampMs - releasedStart;
    return {
      ...state,
      handsReleasedAtMs: releasedStart,
      releaseReadyForRepeat: elapsedRelease >= config.releaseWindowMs,
    };
  }

  return state;
}

export function commitProvisionalNow(
  state: TokenStabilizerState,
  timestampMs: number,
  config: StabilizerConfig = DEFAULT_STABILIZER_CONFIG,
): TokenStabilizerState {
  if (!state.provisional || state.committed.length >= config.maxTokens) {
    return state;
  }
  const nextToken: CommittedToken = {
    id: `tok-${state.nextId}`,
    gloss: state.provisional.gloss,
    confidence: state.provisional.confidence,
    committedAtMs: timestampMs,
    source: "camera",
  };
  return {
    provisional: null,
    committed: [...state.committed, nextToken],
    lastCommittedGloss: nextToken.gloss,
    handsReleasedAtMs: timestampMs,
    releaseReadyForRepeat: false,
    nextId: state.nextId + 1,
  };
}

export function insertToken(
  state: TokenStabilizerState,
  rawGloss: string,
  index?: number,
  config: StabilizerConfig = DEFAULT_STABILIZER_CONFIG,
): TokenStabilizerState {
  const gloss = normalizeGloss(rawGloss);
  if (!gloss || state.committed.length >= config.maxTokens) return state;

  const entry: CommittedToken = {
    id: `tok-${state.nextId}`,
    gloss,
    confidence: 1,
    committedAtMs: Date.now(),
    source: "manual",
  };

  const next = [...state.committed];
  if (
    index !== undefined &&
    Number.isInteger(index) &&
    index >= 0 &&
    index <= next.length
  ) {
    next.splice(index, 0, entry);
  } else {
    next.push(entry);
  }

  return {
    ...state,
    committed: next,
    lastCommittedGloss: entry.gloss,
    releaseReadyForRepeat: true,
    nextId: state.nextId + 1,
  };
}

export function editToken(
  state: TokenStabilizerState,
  id: string,
  rawNextGloss: string,
): TokenStabilizerState {
  const nextGloss = normalizeGloss(rawNextGloss);
  if (!nextGloss) return state;
  return {
    ...state,
    committed: state.committed.map((item) =>
      item.id === id ? { ...item, gloss: nextGloss } : item,
    ),
  };
}

export function removeToken(
  state: TokenStabilizerState,
  id: string,
): TokenStabilizerState {
  const nextCommitted = state.committed.filter((item) => item.id !== id);
  const last = nextCommitted[nextCommitted.length - 1];
  return {
    ...state,
    committed: nextCommitted,
    lastCommittedGloss: last ? last.gloss : null,
  };
}

export function clearAllTokens(
  state: TokenStabilizerState,
): TokenStabilizerState {
  return {
    ...INITIAL_TOKEN_STABILIZER_STATE,
    nextId: state.nextId,
  };
}

