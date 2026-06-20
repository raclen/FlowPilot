(function attachBackgroundRuntimeState(root, factory) {
  root.MultiPageBackgroundRuntimeState = factory();
})(typeof self !== 'undefined' ? self : globalThis, function createBackgroundRuntimeStateModule() {
  /**
   * Runtime state helper keeps session data in two synchronized shapes:
   * 1) flattened legacy fields for backward compatibility,
   * 2) structured `runtimeState` tree for safer modular updates.
   *
   * This module centralizes normalization so all callers apply the same rules.
   */
  function createRuntimeStateHelpers(deps = {}) {
    const {
      DEFAULT_ACTIVE_FLOW_ID = 'openai',
      defaultNodeStatuses = {},
    } = deps;

    /**
     * Fields shared across flows and services.
     */
    const RUNTIME_SHARED_FIELDS = Object.freeze([
      'automationWindowId',
      'tabRegistry',
      'sourceLastUrls',
      'flowStartTime',
    ]);
    /**
     * Proxy-service runtime fields projected into `serviceState.proxy`.
     */
    const RUNTIME_PROXY_FIELDS = Object.freeze([
      'ipProxyApiPool',
      'ipProxyApiCurrentIndex',
      'ipProxyApiCurrent',
      'ipProxyAccountPool',
      'ipProxyAccountCurrentIndex',
      'ipProxyAccountCurrent',
      'ipProxyPool',
      'ipProxyCurrentIndex',
      'ipProxyCurrent',
    ]);
    /**
     * OpenAI flow runtime fields grouped by business domain.
     * Grouped schema keeps read/write projection predictable.
     */
    const OPENAI_FLOW_FIELD_GROUPS = Object.freeze({
      auth: Object.freeze([
        'oauthUrl',
        'localhostUrl',
      ]),
      platformBinding: Object.freeze([
        'cpaOAuthState',
        'cpaManagementOrigin',
        'sub2apiSessionId',
        'sub2apiOAuthState',
        'sub2apiGroupId',
        'sub2apiDraftName',
        'sub2apiProxyId',
        'sub2apiGroupIds',
        'codex2apiSessionId',
        'codex2apiOAuthState',
      ]),
      plus: Object.freeze([
        'plusCheckoutTabId',
        'plusCheckoutUrl',
        'plusCheckoutCountry',
        'plusCheckoutCurrency',
        'plusCheckoutSource',
        'plusBillingCountryText',
        'plusBillingAddress',
        'plusPaypalApprovedAt',
        'plusGoPayApprovedAt',
        'plusReturnUrl',
        'plusManualConfirmationPending',
        'plusManualConfirmationRequestId',
        'plusManualConfirmationStep',
        'plusManualConfirmationMethod',
        'plusManualConfirmationTitle',
        'plusManualConfirmationMessage',
        'gopayHelperReferenceId',
        'gopayHelperGoPayGuid',
        'gopayHelperRedirectUrl',
        'gopayHelperNextAction',
        'gopayHelperFlowId',
        'gopayHelperChallengeId',
        'gopayHelperStartPayload',
        'gopayHelperTaskId',
        'gopayHelperTaskStatus',
        'gopayHelperStatusText',
        'gopayHelperRemoteStage',
        'gopayHelperApiWaitingFor',
        'gopayHelperApiInputDeadlineAt',
        'gopayHelperApiInputWaitSeconds',
        'gopayHelperLastInputError',
        'gopayHelperOtpInvalidCount',
        'gopayHelperFailureStage',
        'gopayHelperFailureDetail',
        'gopayHelperTaskPayload',
        'gopayHelperOrderCreatedAt',
        'gopayHelperTaskProgressSignature',
        'gopayHelperTaskProgressAt',
        'gopayHelperTaskProgressTaskId',
        'gopayHelperPinPayload',
        'gopayHelperResolvedOtp',
        'gopayHelperOtpRequestId',
        'gopayHelperOtpReferenceId',
      ]),
      phoneVerification: Object.freeze([
        'currentPhoneActivation',
        'phoneNumber',
        'currentPhoneVerificationCode',
        'currentPhoneVerificationCountdownEndsAt',
        'currentPhoneVerificationCountdownWindowIndex',
        'currentPhoneVerificationCountdownWindowTotal',
        'reusablePhoneActivation',
        'freeReusablePhoneActivation',
        'phoneReusableActivationPool',
        'signupPhoneNumber',
        'signupPhoneActivation',
        'signupPhoneCompletedActivation',
        'signupPhoneVerificationRequestedAt',
        'signupPhoneVerificationPurpose',
      ]),
      luckmail: Object.freeze([
        'currentLuckmailPurchase',
        'currentLuckmailMailCursor',
        'currentYydsMailInbox',
      ]),
      identity: Object.freeze([
        'resolvedSignupMethod',
        'accountIdentifierType',
        'accountIdentifier',
        'registrationEmailState',
        'email',
        'password',
        'lastEmailTimestamp',
        'lastSignupCode',
        'lastLoginCode',
        'step8VerificationTargetEmail',
      ]),
    });
    /**
     * Flow -> field-group schema registry.
     */
    const FLOW_FIELD_GROUPS = Object.freeze({
      openai: OPENAI_FLOW_FIELD_GROUPS,
    });

    /**
     * Guards plain object checks used by normalizers.
     */
    function isPlainObject(value) {
      return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
    }

    /**
     * Deep clone helper to avoid leaking mutable references.
     */
    function cloneValue(value) {
      if (Array.isArray(value)) {
        return value.map((item) => cloneValue(item));
      }
      if (isPlainObject(value)) {
        return Object.fromEntries(
          Object.entries(value).map(([key, entryValue]) => [key, cloneValue(entryValue)])
        );
      }
      return value;
    }

    /**
     * Normalizes non-object values into safe empty objects.
     */
    function normalizePlainObject(value) {
      return isPlainObject(value) ? value : {};
    }

    /**
     * Normalizes active flow id and applies default fallback.
     */
    function normalizeFlowId(value = '') {
      const normalized = String(value || '').trim().toLowerCase();
      return normalized || DEFAULT_ACTIVE_FLOW_ID;
    }

    /**
     * Run id is treated as opaque string token.
     */
    function normalizeRunId(value = '') {
      return String(value || '').trim();
    }

    /**
     * Ensures node status always has deterministic fallback.
     */
    function normalizeNodeStatus(value = '') {
      const normalized = String(value || '').trim().toLowerCase();
      if (!normalized) {
        return 'pending';
      }
      return normalized;
    }

    /**
     * Builds canonical node status map from injected defaults.
     */
    function buildDefaultNodeStatuses() {
      return Object.fromEntries(
        Object.entries(normalizePlainObject(defaultNodeStatuses)).map(([key, value]) => [
          String(key),
          normalizeNodeStatus(value),
        ])
      );
    }

    /**
     * Merges incoming status overrides on top of default status map.
     */
    function normalizeNodeStatuses(value) {
      const base = buildDefaultNodeStatuses();
      if (!isPlainObject(value)) {
        return base;
      }

      const next = { ...base };
      for (const [key, status] of Object.entries(value)) {
        const nodeId = String(key || '').trim();
        if (!nodeId) continue;
        next[nodeId] = normalizeNodeStatus(status);
      }
      return next;
    }

    /**
     * Picks only own defined fields from source and deep clones each value.
     */
    function pickDefinedFields(state = {}, fields = []) {
      const next = {};
      for (const field of fields) {
        if (Object.prototype.hasOwnProperty.call(state, field)) {
          next[field] = cloneValue(state[field]);
        }
      }
      return next;
    }

    /**
     * Rebuilds `sharedState` from base runtime state + flattened overrides.
     */
    function buildSharedState(baseValue = {}, state = {}) {
      return {
        ...cloneValue(normalizePlainObject(baseValue)),
        ...pickDefinedFields(state, RUNTIME_SHARED_FIELDS),
      };
    }

    /**
     * Rebuilds `serviceState` with proxy sub-state projection.
     */
    function buildServiceState(baseValue = {}, state = {}) {
      const base = cloneValue(normalizePlainObject(baseValue));
      return {
        ...base,
        proxy: {
          ...cloneValue(normalizePlainObject(base.proxy)),
          ...pickDefinedFields(state, RUNTIME_PROXY_FIELDS),
        },
      };
    }

    /**
     * Rebuilds flow-scoped runtime state by applying each field group projection.
     */
    function buildScopedFlowState(baseFlowState = {}, state = {}, flowId = 'openai') {
      const fieldGroups = FLOW_FIELD_GROUPS[flowId] || {};
      const baseScopedState = cloneValue(normalizePlainObject(baseFlowState[flowId]));
      const scopedState = {
        ...baseScopedState,
      };

      for (const [groupKey, fields] of Object.entries(fieldGroups)) {
        scopedState[groupKey] = {
          ...cloneValue(normalizePlainObject(baseScopedState[groupKey])),
          ...pickDefinedFields(state, fields),
        };
      }

      return scopedState;
    }

    /**
     * Rebuilds all flow-scoped state trees.
     */
    function buildFlowState(baseValue = {}, state = {}) {
      const baseFlowState = cloneValue(normalizePlainObject(baseValue));
      return {
        ...baseFlowState,
        openai: buildScopedFlowState(baseFlowState, state, 'openai'),
      };
    }

    /**
     * Flattens all declared flow runtime field names for projection helpers.
     */
    function listFlowFieldNames() {
      const fields = [];
      for (const flowGroups of Object.values(FLOW_FIELD_GROUPS)) {
        for (const groupFields of Object.values(normalizePlainObject(flowGroups))) {
          for (const field of Array.isArray(groupFields) ? groupFields : []) {
            const normalizedField = String(field || '').trim();
            if (normalizedField) {
              fields.push(normalizedField);
            }
          }
        }
      }
      return Array.from(new Set(fields));
    }

    /**
     * Derived field collections used by patch normalization.
     */
    const FLOW_RUNTIME_FIELDS = Object.freeze(listFlowFieldNames());
    const RUNTIME_TOP_LEVEL_FIELDS = Object.freeze([
      ...RUNTIME_SHARED_FIELDS,
      ...RUNTIME_PROXY_FIELDS,
      ...FLOW_RUNTIME_FIELDS,
    ]);
    const RUNTIME_TOP_LEVEL_FIELD_SET = new Set(RUNTIME_TOP_LEVEL_FIELDS);
    const RUNTIME_PATCH_IGNORED_KEYS = new Set([
      'runtimeState',
      'flowState',
      'sharedState',
      'serviceState',
      'flows',
      'shared',
      'services',
      'currentStep',
      'stepStatuses',
      'legacyStepCompat',
      'flowId',
      'runId',
      'activeFlowId',
      'activeRunId',
      'currentNodeId',
      'nodeStatuses',
      ...RUNTIME_TOP_LEVEL_FIELDS,
    ]);

    /**
     * Projects nested flowState.*.* fields back to flattened top-level shape.
     */
    function projectScopedFlowFields(flowState = {}) {
      const next = {};
      for (const [flowId, fieldGroups] of Object.entries(FLOW_FIELD_GROUPS)) {
        const scopedState = normalizePlainObject(normalizePlainObject(flowState)[flowId]);
        for (const [groupKey, fields] of Object.entries(fieldGroups)) {
          const group = normalizePlainObject(scopedState[groupKey]);
          Object.assign(next, pickDefinedFields(group, fields));
        }
      }
      return next;
    }

    /**
     * Projects runtimeState into legacy top-level fields used by old callers.
     */
    function projectRuntimeViewFields(runtimeState = {}) {
      const normalizedRuntimeState = normalizePlainObject(runtimeState);
      return {
        ...pickDefinedFields(
          normalizePlainObject(normalizedRuntimeState.sharedState),
          RUNTIME_SHARED_FIELDS
        ),
        ...pickDefinedFields(
          normalizePlainObject(normalizePlainObject(normalizedRuntimeState.serviceState).proxy),
          RUNTIME_PROXY_FIELDS
        ),
        ...projectScopedFlowFields(normalizedRuntimeState.flowState),
      };
    }

    /**
     * Normalizes update payloads from mixed callers.
     * Supports:
     * - legacy flattened keys,
     * - `runtimeState` nested keys,
     * - standalone shared/service/flow state patches.
     */
    function buildRuntimeInputFromPatch(updates = {}) {
      const normalizedUpdates = normalizePlainObject(updates);
      const runtimeStatePatch = normalizePlainObject(normalizedUpdates.runtimeState);
      const next = {
        ...pickDefinedFields(normalizedUpdates, [
          'flowId',
          'runId',
          'activeFlowId',
          'activeRunId',
          'currentNodeId',
          'nodeStatuses',
        ]),
        ...pickDefinedFields(runtimeStatePatch, [
          'flowId',
          'runId',
          'activeFlowId',
          'activeRunId',
          'currentNodeId',
          'nodeStatuses',
        ]),
        ...projectRuntimeViewFields(runtimeStatePatch),
        ...pickDefinedFields(normalizedUpdates, RUNTIME_TOP_LEVEL_FIELDS),
      };

      if (Object.prototype.hasOwnProperty.call(normalizedUpdates, 'sharedState')) {
        Object.assign(
          next,
          pickDefinedFields(normalizePlainObject(normalizedUpdates.sharedState), RUNTIME_SHARED_FIELDS)
        );
      }
      if (Object.prototype.hasOwnProperty.call(normalizedUpdates, 'serviceState')) {
        Object.assign(
          next,
          pickDefinedFields(
            normalizePlainObject(normalizePlainObject(normalizedUpdates.serviceState).proxy),
            RUNTIME_PROXY_FIELDS
          )
        );
      }
      if (Object.prototype.hasOwnProperty.call(normalizedUpdates, 'flowState')) {
        Object.assign(next, projectScopedFlowFields(normalizedUpdates.flowState));
      }
      if (!Object.prototype.hasOwnProperty.call(next, 'flowId') && Object.prototype.hasOwnProperty.call(next, 'activeFlowId')) {
        next.flowId = next.activeFlowId;
      }
      if (!Object.prototype.hasOwnProperty.call(next, 'runId') && Object.prototype.hasOwnProperty.call(next, 'activeRunId')) {
        next.runId = next.activeRunId;
      }
      return next;
    }

    /**
     * Canonical empty runtime state shape.
     */
    function buildRuntimeStateDefault() {
      return {
        flowId: DEFAULT_ACTIVE_FLOW_ID,
        runId: '',
        activeFlowId: DEFAULT_ACTIVE_FLOW_ID,
        activeRunId: '',
        currentNodeId: '',
        nodeStatuses: {},
        sharedState: {},
        serviceState: {
          proxy: {},
        },
        flowState: {
          openai: {
            auth: {},
            platformBinding: {},
            plus: {},
            phoneVerification: {},
            luckmail: {},
            identity: {},
          },
        },
      };
    }

    /**
     * Produces fully normalized runtime state by merging:
     * defaults -> existing runtimeState -> flattened overrides.
     */
    function ensureRuntimeState(state = {}) {
      const baseRuntimeState = {
        ...buildRuntimeStateDefault(),
        ...cloneValue(normalizePlainObject(state.runtimeState)),
      };
      const activeFlowId = normalizeFlowId(
        Object.prototype.hasOwnProperty.call(state, 'activeFlowId')
          ? state.activeFlowId
          : Object.prototype.hasOwnProperty.call(state, 'flowId')
          ? state.flowId
          : Object.prototype.hasOwnProperty.call(baseRuntimeState, 'activeFlowId')
            ? baseRuntimeState.activeFlowId
          : baseRuntimeState.flowId
      );
      const currentNodeId = String(
        Object.prototype.hasOwnProperty.call(state, 'currentNodeId')
          ? state.currentNodeId
          : baseRuntimeState.currentNodeId
      ).trim();
      const nodeStatuses = normalizeNodeStatuses(
        Object.prototype.hasOwnProperty.call(state, 'nodeStatuses')
          ? state.nodeStatuses
          : baseRuntimeState.nodeStatuses
      );

      return {
        ...baseRuntimeState,
        flowId: activeFlowId,
        activeFlowId,
        runId: normalizeRunId(
          Object.prototype.hasOwnProperty.call(state, 'runId')
            ? state.runId
            : Object.prototype.hasOwnProperty.call(state, 'activeRunId')
              ? state.activeRunId
              : Object.prototype.hasOwnProperty.call(baseRuntimeState, 'runId')
                ? baseRuntimeState.runId
                : baseRuntimeState.activeRunId
        ),
        activeRunId: normalizeRunId(
          Object.prototype.hasOwnProperty.call(state, 'runId')
            ? state.runId
            : Object.prototype.hasOwnProperty.call(state, 'activeRunId')
              ? state.activeRunId
              : Object.prototype.hasOwnProperty.call(baseRuntimeState, 'runId')
                ? baseRuntimeState.runId
                : baseRuntimeState.activeRunId
        ),
        currentNodeId,
        nodeStatuses,
        sharedState: buildSharedState(baseRuntimeState.sharedState, state),
        serviceState: buildServiceState(baseRuntimeState.serviceState, state),
        flowState: buildFlowState(baseRuntimeState.flowState, state),
      };
    }

    /**
     * Builds persistent patch payload by removing runtime-only keys.
     */
    function buildPersistentPatchPayload(updates = {}) {
      const next = {};
      for (const [key, value] of Object.entries(normalizePlainObject(updates))) {
        if (RUNTIME_PATCH_IGNORED_KEYS.has(key)) {
          continue;
        }
        next[key] = cloneValue(value);
      }
      return next;
    }

    /**
     * Produces complete state view with both legacy and structured shapes.
     */
    function buildStateView(state = {}) {
      const runtimeState = ensureRuntimeState(state);
      return {
        ...state,
        ...projectRuntimeViewFields(runtimeState),
        flowId: runtimeState.flowId,
        runId: runtimeState.runId,
        activeFlowId: runtimeState.activeFlowId,
        activeRunId: runtimeState.activeRunId,
        currentNodeId: runtimeState.currentNodeId,
        nodeStatuses: cloneValue(runtimeState.nodeStatuses),
        flowState: cloneValue(runtimeState.flowState),
        sharedState: cloneValue(runtimeState.sharedState),
        serviceState: cloneValue(runtimeState.serviceState),
        flows: cloneValue(runtimeState.flowState),
        shared: cloneValue(runtimeState.sharedState),
        services: cloneValue(runtimeState.serviceState),
        runtimeState,
      };
    }

    /**
     * Applies update patch against current session state and returns:
     * - filtered persistent payload,
     * - normalized runtime snapshot.
     */
    function buildSessionStatePatch(currentState = {}, updates = {}) {
      const currentRuntimeState = ensureRuntimeState(currentState);
      const runtimeState = ensureRuntimeState({
        runtimeState: currentRuntimeState,
        ...projectRuntimeViewFields(currentRuntimeState),
        ...buildRuntimeInputFromPatch(updates),
      });

      return {
        ...buildPersistentPatchPayload(updates),
        flowId: runtimeState.flowId,
        runId: runtimeState.runId,
        activeFlowId: runtimeState.activeFlowId,
        activeRunId: runtimeState.activeRunId,
        currentNodeId: runtimeState.currentNodeId,
        nodeStatuses: cloneValue(runtimeState.nodeStatuses),
        runtimeState,
      };
    }

    return {
      DEFAULT_ACTIVE_FLOW_ID,
      FLOW_FIELD_GROUPS,
      OPENAI_FLOW_FIELD_GROUPS,
      RUNTIME_PROXY_FIELDS,
      RUNTIME_SHARED_FIELDS,
      buildDefaultRuntimeState: buildRuntimeStateDefault,
      buildSessionStatePatch,
      buildStateView,
      ensureRuntimeState,
    };
  }

  return {
    createRuntimeStateHelpers,
  };
});
