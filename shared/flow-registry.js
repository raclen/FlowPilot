(function attachMultiPageFlowRegistry(root, factory) {
  root.MultiPageFlowRegistry = factory();
})(typeof self !== 'undefined' ? self : globalThis, function createFlowRegistryModule() {
  /**
   * Flow registry is the single source of truth for:
   * 1) flow and target metadata,
   * 2) sidepanel settings group visibility,
   * 3) runtime source / driver registration.
   *
   * Current product version keeps only the `openai` flow active.
   * Most normalizers intentionally converge unknown input to openai defaults.
   */
  const DEFAULT_FLOW_ID = 'openai';
  const DEFAULT_OPENAI_TARGET_ID = 'cpa';
  const OPENAI_TARGET_IDS = Object.freeze(['cpa', 'sub2api', 'codex2api']);
  const SHARED_SERVICE_IDS = Object.freeze(['account', 'email', 'proxy']);

  /**
   * Baseline capability contract shared across all flows.
   * Individual flow entries can override any field in this object.
   */
  const DEFAULT_FLOW_CAPABILITIES = Object.freeze({
    supportsEmailSignup: true,
    supportsPhoneSignup: false,
    supportsPhoneVerificationSettings: false,
    supportsPlusMode: false,
    supportsContributionMode: false,
    supportsAccountContribution: false,
    supportsOpenAiOAuthContribution: false,
    contributionAdapterIds: [],
    supportedTargetIds: [],
    supportsLuckmail: false,
    supportsOauthTimeoutBudget: false,
    canSwitchFlow: false,
    stepDefinitionMode: 'default',
    targetSelectorLabel: '来源',
  });

  /**
   * Deep-freezes registry definitions so they stay immutable at runtime.
   * This prevents accidental mutation from UI/runtime integration code.
   */
  function freezeDeep(value) {
    if (!value || typeof value !== 'object' || Object.isFrozen(value)) {
      return value;
    }
    Object.getOwnPropertyNames(value).forEach((key) => {
      freezeDeep(value[key]);
    });
    return Object.freeze(value);
  }

  /**
   * Static flow metadata table.
   * It bundles sidepanel groups, runtime page sources and driver command maps.
   */
  const FLOW_DEFINITIONS = freezeDeep({
    openai: {
      id: 'openai',
      label: 'Codex / OpenAI',
      services: ['account', 'email', 'proxy'],
      capabilities: {
        ...DEFAULT_FLOW_CAPABILITIES,
        supportsPhoneSignup: true,
        supportsPhoneVerificationSettings: true,
        supportsContributionMode: true,
        supportsAccountContribution: true,
        supportsOpenAiOAuthContribution: true,
        contributionAdapterIds: ['openai-oauth', 'openai-codex-file', 'openai-sub2api-file'],
        supportedTargetIds: [...OPENAI_TARGET_IDS],
        supportsLuckmail: true,
        supportsOauthTimeoutBudget: true,
        canSwitchFlow: false,
        stepDefinitionMode: 'openai-basic',
      },
      baseGroups: [
        'openai-phone',
        'openai-oauth',
        'openai-step6',
      ],
      targets: {
        cpa: {
          id: 'cpa',
          label: 'CPA 面板',
          groups: ['openai-target-cpa'],
        },
        sub2api: {
          id: 'sub2api',
          label: 'SUB2API',
          groups: ['openai-target-sub2api'],
        },
        codex2api: {
          id: 'codex2api',
          label: 'Codex2API',
          groups: ['openai-target-codex2api'],
        },
      },
      runtimeSources: {
        'openai-auth': {
          flowId: 'openai',
          kind: 'flow-page',
          label: '认证页',
          readyPolicy: 'allow-child-frame',
          family: 'openai-auth-family',
          driverId: 'content/signup-page',
          cleanupScopes: ['oauth-localhost-callback'],
        },
        chatgpt: {
          flowId: 'openai',
          kind: 'flow-entry',
          label: 'ChatGPT 首页',
          readyPolicy: 'allow-child-frame',
          family: 'chatgpt-entry-family',
          driverId: null,
          cleanupScopes: [],
        },
        'vps-panel': {
          flowId: 'openai',
          kind: 'panel-page',
          label: 'CPA 面板',
          readyPolicy: 'allow-child-frame',
          family: 'vps-panel-family',
          driverId: 'content/vps-panel',
          cleanupScopes: [],
        },
        'platform-panel': {
          flowId: 'openai',
          kind: 'virtual-page',
          label: '平台回调面板',
          readyPolicy: 'disabled',
          family: 'platform-panel-family',
          driverId: 'content/platform-panel',
          cleanupScopes: [],
        },
        'sub2api-panel': {
          flowId: 'openai',
          kind: 'panel-page',
          label: 'SUB2API 后台',
          readyPolicy: 'allow-child-frame',
          family: 'sub2api-panel-family',
          driverId: 'content/sub2api-panel',
          cleanupScopes: [],
        },
        'codex2api-panel': {
          flowId: 'openai',
          kind: 'panel-page',
          label: 'Codex2API 后台',
          readyPolicy: 'allow-child-frame',
          family: 'codex2api-panel-family',
          driverId: 'content/sub2api-panel',
          cleanupScopes: [],
        },
      },
      driverDefinitions: {
        'content/signup-page': {
          sourceId: 'openai-auth',
          commands: [
            'submit-signup-email',
            'fill-password',
            'fill-profile',
            'oauth-login',
            'submit-verification-code',
            'post-login-phone-verification',
            'bind-email',
            'fetch-bind-email-code',
            'confirm-oauth',
            'detect-auth-state',
          ],
        },
        'content/sub2api-panel': {
          sourceId: 'sub2api-panel',
          commands: ['open-panel', 'fetch-oauth-url', 'platform-verify'],
        },
        'content/vps-panel': {
          sourceId: 'vps-panel',
          commands: ['open-panel', 'fetch-oauth-url', 'platform-verify'],
        },
        'content/platform-panel': {
          sourceId: 'platform-panel',
          commands: ['platform-verify', 'fetch-oauth-url'],
        },
      },
    },
  });

  /**
   * Sidepanel settings schema fragments keyed by group id.
   * `getVisibleGroupIds` composes these groups by flow + target + shared services.
   */
  const SETTINGS_GROUP_DEFINITIONS = freezeDeep({
    'service-account': {
      id: 'service-account',
      label: '账户',
      rowIds: ['row-custom-password'],
    },
    'service-email': {
      id: 'service-email',
      label: '邮箱服务',
    },
    'service-proxy': {
      id: 'service-proxy',
      label: 'IP 代理',
      sectionIds: ['ip-proxy-section'],
    },
    'openai-target-cpa': {
      id: 'openai-target-cpa',
      label: 'CPA 来源',
      rowIds: ['row-vps-url', 'row-vps-password', 'row-local-cpa-step9-mode'],
    },
    'openai-target-sub2api': {
      id: 'openai-target-sub2api',
      label: 'SUB2API 来源',
      rowIds: [
        'row-sub2api-url',
        'row-sub2api-email',
        'row-sub2api-password',
        'row-sub2api-group',
        'row-sub2api-account-priority',
        'row-sub2api-default-proxy',
      ],
    },
    'openai-target-codex2api': {
      id: 'openai-target-codex2api',
      label: 'Codex2API 来源',
      rowIds: ['row-codex2api-url', 'row-codex2api-admin-key'],
    },
    'openai-phone': {
      id: 'openai-phone',
      label: '接码设置',
      sectionIds: ['phone-verification-section'],
      rowIds: [],
    },
    'openai-oauth': {
      id: 'openai-oauth',
      label: 'OAuth',
      rowIds: ['row-oauth-flow-timeout', 'row-oauth-display'],
    },
    'openai-step6': {
      id: 'openai-step6',
      label: '第六步',
      rowIds: ['row-step6-cookie-settings'],
    },
  });

  /**
   * Normalizes any incoming flow id.
   * Note: unknown flows are intentionally coerced to openai for compatibility.
   */
  function normalizeFlowId(value = '', fallback = DEFAULT_FLOW_ID) {
    const normalized = String(value || '').trim().toLowerCase();
    if (normalized === DEFAULT_FLOW_ID) {
      return DEFAULT_FLOW_ID;
    }
    const fallbackValue = String(fallback || '').trim().toLowerCase();
    return fallbackValue === DEFAULT_FLOW_ID ? DEFAULT_FLOW_ID : DEFAULT_FLOW_ID;
  }

  /**
   * Returns all flow ids physically defined in `FLOW_DEFINITIONS`.
   */
  function getRegisteredFlowIds() {
    return Object.keys(FLOW_DEFINITIONS);
  }

  /**
   * Returns an immutable flow definition, always with a safe fallback.
   */
  function getFlowDefinition(flowId) {
    return FLOW_DEFINITIONS[normalizeFlowId(flowId)] || FLOW_DEFINITIONS[DEFAULT_FLOW_ID];
  }

  /**
   * Human-friendly flow label used by UI/logging surfaces.
   */
  function getFlowLabel(flowId) {
    return getFlowDefinition(flowId)?.label || DEFAULT_FLOW_ID;
  }

  /**
   * Returns target default by flow.
   * Kept explicit to support future multi-flow expansion.
   */
  function getDefaultTargetId(flowId) {
    const normalizedFlowId = normalizeFlowId(flowId);
    if (normalizedFlowId === DEFAULT_FLOW_ID) {
      return DEFAULT_OPENAI_TARGET_ID;
    }
    return DEFAULT_OPENAI_TARGET_ID;
  }

  /**
   * Validates and normalizes openai target ids.
   */
  function normalizeOpenAiTargetId(value = '', fallback = DEFAULT_OPENAI_TARGET_ID) {
    const normalized = String(value || '').trim().toLowerCase();
    if (OPENAI_TARGET_IDS.includes(normalized)) {
      return normalized;
    }
    const fallbackValue = String(fallback || '').trim().toLowerCase();
    return OPENAI_TARGET_IDS.includes(fallbackValue)
      ? fallbackValue
      : DEFAULT_OPENAI_TARGET_ID;
  }

  /**
   * Generic target id normalizer. For now it aliases to openai target rules.
   */
  function normalizeTargetId(flowId, targetId = '', fallback = undefined) {
    return normalizeOpenAiTargetId(
      targetId,
      fallback || DEFAULT_OPENAI_TARGET_ID
    );
  }

  /**
   * Returns target map for a flow, keyed by target id.
   */
  function getTargetDefinitions(flowId) {
    return getFlowDefinition(flowId)?.targets || {};
  }

  /**
   * Returns one target definition with fully normalized ids.
   */
  function getTargetDefinition(flowId, targetId) {
    const normalizedFlowId = normalizeFlowId(flowId);
    const normalizedTargetId = normalizeTargetId(
      normalizedFlowId,
      targetId,
      getDefaultTargetId(normalizedFlowId)
    );
    return getTargetDefinitions(normalizedFlowId)[normalizedTargetId] || null;
  }

  /**
   * Returns target definitions as a list for rendering selectors.
   */
  function getTargetOptions(flowId) {
    return Object.values(getTargetDefinitions(flowId));
  }

  /**
   * Resolves target label from definitions. Falls back to normalized id.
   */
  function getTargetLabel(flowId, targetId) {
    return getTargetDefinition(flowId, targetId)?.label
      || normalizeTargetId(flowId, targetId);
  }

  /**
   * Publication targets are intentionally disabled in current version.
   * Keep this API as a stable extension point for future rollout.
   */
  function getPublicationTargetDefinitions() {
    return {};
  }

  /**
   * Publication targets are intentionally disabled in current version.
   */
  function getPublicationTargetDefinition() {
    return null;
  }

  /**
   * Resolves effective flow capabilities by merging defaults + flow overrides.
   */
  function getFlowCapabilities(flowId) {
    return {
      ...DEFAULT_FLOW_CAPABILITIES,
      ...(getFlowDefinition(flowId)?.capabilities || {}),
    };
  }

  /**
   * Computes visible settings group ids for sidepanel:
   * base flow groups + target groups + optional shared service groups.
   */
  function getVisibleGroupIds(flowId, targetId, options = {}) {
    const normalizedFlowId = normalizeFlowId(flowId);
    const flowDefinition = getFlowDefinition(normalizedFlowId);
    const normalizedTargetId = normalizeTargetId(
      normalizedFlowId,
      targetId,
      getDefaultTargetId(normalizedFlowId)
    );
    const targetDefinition = getTargetDefinition(normalizedFlowId, normalizedTargetId);
    const includeSharedServices = options?.includeSharedServices !== false;
    const serviceGroups = includeSharedServices
      ? (Array.isArray(flowDefinition?.services)
        ? flowDefinition.services.map((serviceId) => `service-${serviceId}`)
        : [])
      : [];
    return Array.from(new Set([
      ...(Array.isArray(flowDefinition?.baseGroups) ? flowDefinition.baseGroups : []),
      ...(Array.isArray(targetDefinition?.groups) ? targetDefinition.groups : []),
      ...serviceGroups,
    ]));
  }

  /**
   * Returns one settings group schema definition.
   */
  function getSettingsGroupDefinition(groupId) {
    const normalizedGroupId = String(groupId || '').trim();
    return SETTINGS_GROUP_DEFINITIONS[normalizedGroupId] || null;
  }

  /**
   * Returns full immutable settings group map.
   */
  function getSettingsGroupDefinitions() {
    return SETTINGS_GROUP_DEFINITIONS;
  }

  /**
   * Flattens runtime source definitions from all flows into one map.
   */
  function getRuntimeSourceDefinitions() {
    const next = {};
    Object.values(FLOW_DEFINITIONS).forEach((flowDefinition) => {
      Object.assign(next, flowDefinition.runtimeSources || {});
    });
    return next;
  }

  /**
   * Flattens content-driver command definitions from all flows into one map.
   */
  function getDriverDefinitions() {
    const next = {};
    Object.values(FLOW_DEFINITIONS).forEach((flowDefinition) => {
      Object.assign(next, flowDefinition.driverDefinitions || {});
    });
    return next;
  }

  return {
    DEFAULT_FLOW_CAPABILITIES,
    DEFAULT_FLOW_ID,
    DEFAULT_OPENAI_TARGET_ID,
    FLOW_DEFINITIONS,
    OPENAI_TARGET_IDS,
    SETTINGS_GROUP_DEFINITIONS,
    SHARED_SERVICE_IDS,
    getDriverDefinitions,
    getDefaultTargetId,
    getFlowCapabilities,
    getFlowDefinition,
    getFlowLabel,
    getPublicationTargetDefinition,
    getPublicationTargetDefinitions,
    getRegisteredFlowIds,
    getRuntimeSourceDefinitions,
    getSettingsGroupDefinition,
    getSettingsGroupDefinitions,
    getTargetDefinition,
    getTargetDefinitions,
    getTargetLabel,
    getTargetOptions,
    getVisibleGroupIds,
    normalizeFlowId,
    normalizeOpenAiTargetId,
    normalizeTargetId,
  };
});
