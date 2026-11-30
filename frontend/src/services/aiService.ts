import { ChatMessage } from '../types/chat';
import { initialChatMessages } from '../data/mockChat';
import { queryAutonomousEngine } from './aiEngine';
import { queryLiveLLM, getAISettings } from './aiLiveProvider';
import {
  buildLiveClusterContextText,
  tryAnswerWithLiveCluster,
} from './aiLiveClusterAnalyzer';
import { kubernetesService } from './kubernetesService';

const delay = (ms: number = 250) => new Promise((resolve) => setTimeout(resolve, ms));

export const aiService = {
  /**
   * Returns initial conversation messages enriched with live Kubernetes connectivity when available.
   */
  async getInitialHistory(): Promise<ChatMessage[]> {
    try {
      const conn = await kubernetesService.getConnection();
      if (conn.connected) {
        const liveWelcome: ChatMessage = {
          id: 'msg-welcome-live',
          sender: 'assistant',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          text: `Hello, I am OpsPilot, your Kubernetes Operations Assistant.

I am connected to your **live Kubernetes cluster** (\`${conn.clusterName ?? 'kind'}\`, \`${conn.kubernetesVersion ?? ''}\`) and also have access to OpsPilot incident history (\`INC-102\`).

Ask me to inspect failing pods, container logs, events, or cluster nodes directly from your live cluster!`,
          suggestedFollowUps: [
            'Diagnose failing pods in live cluster',
            'Show live cluster status & nodes',
            'Show pods in opspilot-demo',
            'Show recent live cluster events',
            'Why is the backend unhealthy?',
          ],
        };
        return [liveWelcome];
      }
    } catch {
      // Fallback to default seeded welcome if live K8s endpoint is unavailable
    }

    await delay(50);
    return [...initialChatMessages];
  },

  /**
   * Process and respond to ANY user prompt or operational query.
   * Integrates live Kubernetes cluster telemetry into both Live Cloud LLM and
   * the built-in Autonomous SRE Reasoning Engine.
   */
  async sendQuery(
    query: string,
    history: ChatMessage[] = []
  ): Promise<ChatMessage> {
    const trimmed = query.trim();
    if (!trimmed) {
      throw new Error('Query cannot be empty');
    }

    const settings = getAISettings();
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const isLiveConfigured =
      settings.provider !== 'autonomous' && Boolean(settings.apiKey?.trim());

    // 1. Attempt Live Cloud LLM if user configured an API key (enriched with live K8s context)
    if (isLiveConfigured) {
      try {
        const compactHistory = history.map((m) => ({
          sender: m.sender,
          text: m.text,
        }));

        const liveClusterContext = await buildLiveClusterContextText();
        const liveResult = await queryLiveLLM(trimmed, compactHistory, liveClusterContext);

        const liveAuto = await tryAnswerWithLiveCluster(trimmed);
        let evidence = liveAuto?.evidence;

        if (!evidence) {
          const qLower = trimmed.toLowerCase();
          if (
            qLower.includes('backend') ||
            qLower.includes('oom') ||
            qLower.includes('crashloop') ||
            qLower.includes('102') ||
            qLower.includes('incident')
          ) {
            evidence = queryAutonomousEngine(trimmed).evidence;
          }
        }

        return {
          id: `msg-${Date.now()}`,
          sender: 'assistant',
          timestamp: now,
          text: liveResult.text,
          confidence: 96,
          evidence,
          suggestedFollowUps: liveResult.suggestedFollowUps,
        };
      } catch (liveError: any) {
        console.warn(
          'Live AI provider request failed. Seamlessly routing to autonomous engine:',
          liveError?.message || liveError
        );
      }
    }

    // 2. Live Kubernetes Cluster Autonomous Diagnostics (if query targets live cluster)
    const liveClusterAnswer = await tryAnswerWithLiveCluster(trimmed);
    if (liveClusterAnswer) {
      return {
        id: `msg-${Date.now()}`,
        sender: 'assistant',
        timestamp: now,
        text: liveClusterAnswer.text,
        confidence: liveClusterAnswer.confidence,
        evidence: liveClusterAnswer.evidence,
        suggestedFollowUps: liveClusterAnswer.suggestedFollowUps,
      };
    }

    // 3. Fallback Autonomous SRE Reasoning Engine (Offline / Seeded / General DevOps)
    await delay(300);
    const autonomousResult = queryAutonomousEngine(trimmed);

    return {
      id: `msg-${Date.now()}`,
      sender: 'assistant',
      timestamp: now,
      text: autonomousResult.text,
      confidence: autonomousResult.confidence,
      evidence: autonomousResult.evidence,
      suggestedFollowUps: autonomousResult.suggestedFollowUps,
    };
  },
};
