(function attachBackgroundWorkflowEngine(root, factory) {
  root.MultiPageBackgroundWorkflowEngine = factory();
})(typeof self !== 'undefined' ? self : globalThis, function createBackgroundWorkflowEngineModule() {
  /**
   * Workflow engine wraps flow-definition reads and node-status operations.
   * It is intentionally side-effect free so callers can use it in:
   * - runtime orchestration,
   * - state reconciliation,
   * - unit tests.
   */
  function createWorkflowEngine(deps = {}) {
    const {
      defaultFlowId = 'openai',
      workflowDefinitions = null,
    } = deps;

    /**
     * Normalizes flow id and applies default fallback.
     */
    function normalizeFlowId(value = '') {
      const normalized = String(value || '').trim().toLowerCase();
      return normalized || defaultFlowId;
    }

    /**
     * Node ids are treated as trimmed string identifiers.
     */
    function normalizeNodeId(value = '') {
      return String(value || '').trim();
    }

    /**
     * Resolves flow id from state shape with legacy compatibility.
     */
    function resolveStateFlowId(state = {}) {
      return normalizeFlowId(state?.flowId || state?.activeFlowId || defaultFlowId);
    }

    /**
     * Resolves workflow definition for a flow.
     * Falls back to a safe empty workflow when no registry is wired.
     */
    function getWorkflow(options = {}) {
      const flowId = normalizeFlowId(options?.flowId || options?.activeFlowId || defaultFlowId);
      if (workflowDefinitions?.getWorkflow) {
        return workflowDefinitions.getWorkflow({
          ...options,
          activeFlowId: flowId,
          flowId,
        });
      }
      return {
        flowId,
        workflowVersion: 1,
        nodes: [],
        nodeIds: [],
      };
    }

    /**
     * Convenience helper to resolve workflow directly from runtime state.
     */
    function getWorkflowForState(state = {}) {
      return getWorkflow({
        ...state,
        flowId: resolveStateFlowId(state),
        activeFlowId: resolveStateFlowId(state),
      });
    }

    /**
     * Returns workflow nodes with array safety guard.
     */
    function getNodesForState(state = {}) {
      return Array.isArray(getWorkflowForState(state).nodes)
        ? getWorkflowForState(state).nodes
        : [];
    }

    /**
     * Returns normalized node id list for current flow.
     */
    function getNodeIdsForState(state = {}) {
      return getNodesForState(state).map((node) => node.nodeId).filter(Boolean);
    }

    /**
     * Finds one node by id in current flow.
     */
    function getNodeById(nodeId, state = {}) {
      const normalizedNodeId = normalizeNodeId(nodeId);
      if (!normalizedNodeId) {
        return null;
      }
      return getNodesForState(state).find((node) => node.nodeId === normalizedNodeId) || null;
    }

    /**
     * Returns numeric display order used by sidepanel progress rendering.
     */
    function getDisplayOrderForNode(nodeId, state = {}) {
      const node = getNodeById(nodeId, state);
      return Number.isFinite(Number(node?.displayOrder)) ? Number(node.displayOrder) : null;
    }

    /**
     * Returns node title with resilient fallback to node id.
     */
    function getNodeTitle(nodeId, state = {}) {
      return getNodeById(nodeId, state)?.title || nodeId || '';
    }

    /**
     * Normalizes node status into a canonical lowercase token.
     */
    function normalizeNodeStatus(value = '') {
      const normalized = String(value || '').trim().toLowerCase();
      return normalized || 'pending';
    }

    /**
     * Builds default pending status map for all nodes in current flow.
     */
    function buildDefaultNodeStatuses(state = {}) {
      return Object.fromEntries(getNodeIdsForState(state).map((nodeId) => [nodeId, 'pending']));
    }

    /**
     * Normalizes runtime status map while discarding unknown node ids.
     */
    function normalizeNodeStatuses(statuses = {}, state = {}) {
      const defaults = buildDefaultNodeStatuses(state);
      const next = { ...defaults };
      if (!statuses || typeof statuses !== 'object' || Array.isArray(statuses)) {
        return next;
      }
      for (const [rawNodeId, rawStatus] of Object.entries(statuses)) {
        const nodeId = normalizeNodeId(rawNodeId);
        if (!nodeId || !Object.prototype.hasOwnProperty.call(defaults, nodeId)) {
          continue;
        }
        next[nodeId] = normalizeNodeStatus(rawStatus);
      }
      return next;
    }

    /**
     * "Done" means node no longer needs execution in forward progress.
     */
    function isNodeDoneStatus(status = '') {
      return ['completed', 'manual_completed', 'skipped'].includes(normalizeNodeStatus(status));
    }

    /**
     * Terminal states include done + hard-stop outcomes.
     */
    function isNodeTerminalStatus(status = '') {
      return ['completed', 'manual_completed', 'skipped', 'failed', 'stopped'].includes(normalizeNodeStatus(status));
    }

    /**
     * Returns all currently running node ids.
     */
    function getRunningNodeIds(statuses = {}, state = {}) {
      const normalizedStatuses = normalizeNodeStatuses(statuses, state);
      return getNodeIdsForState(state).filter((nodeId) => normalizedStatuses[nodeId] === 'running');
    }

    /**
     * Returns first node that is not in done state.
     */
    function getFirstUnfinishedNodeId(statuses = {}, state = {}) {
      const normalizedStatuses = normalizeNodeStatuses(statuses, state);
      return getNodeIdsForState(state).find((nodeId) => !isNodeDoneStatus(normalizedStatuses[nodeId])) || '';
    }

    /**
     * Returns true when at least one node status moved beyond initial pending.
     */
    function hasSavedProgress(statuses = {}, state = {}) {
      const normalizedStatuses = normalizeNodeStatuses(statuses, state);
      return getNodeIdsForState(state).some((nodeId) => normalizeNodeStatus(normalizedStatuses[nodeId]) !== 'pending');
    }

    /**
     * Returns normalized next-node ids declared by a node definition.
     */
    function getNextNodeIds(nodeId, state = {}) {
      const node = getNodeById(nodeId, state);
      if (!node) {
        return [];
      }
      return Array.isArray(node.next) ? node.next.map(normalizeNodeId).filter(Boolean) : [];
    }

    return {
      buildDefaultNodeStatuses,
      getDisplayOrderForNode,
      getFirstUnfinishedNodeId,
      getNextNodeIds,
      getNodeById,
      getNodeIdsForState,
      getNodesForState,
      getNodeTitle,
      getRunningNodeIds,
      getWorkflow,
      getWorkflowForState,
      hasSavedProgress,
      isNodeDoneStatus,
      isNodeTerminalStatus,
      normalizeFlowId,
      normalizeNodeId,
      normalizeNodeStatuses,
      normalizeNodeStatus,
      resolveStateFlowId,
    };
  }

  return {
    createWorkflowEngine,
  };
});
