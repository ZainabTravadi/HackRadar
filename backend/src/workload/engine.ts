import type {
  AllocationRecommendation,
  ImbalanceAlert,
  MemberWorkloadSummary,
  WorkloadMemberInput,
  WorkloadReport,
  WorkloadTaskInput,
} from './types';

function safePercent(num: number, den: number): number {
  if (den <= 0) return 0;
  return Math.round((num / den) * 100);
}

export function analyzeTeamWorkload(
  members: WorkloadMemberInput[],
  tasks: WorkloadTaskInput[]
): WorkloadReport {
  const memberSummaries: MemberWorkloadSummary[] = members.map((member) => {
    const memberTasks = tasks.filter((t) => t.assigneeId === member.id);
    const assignedEstimatedHours = memberTasks.reduce((sum, t) => sum + Math.max(0, t.estimatedHours), 0);
    const remainingEstimatedHours = memberTasks
      .filter((t) => t.status !== 'completed')
      .reduce((sum, t) => sum + Math.max(0, t.estimatedHours), 0);
    const completedEstimatedHours = memberTasks
      .filter((t) => t.status === 'completed')
      .reduce((sum, t) => sum + Math.max(0, t.estimatedHours), 0);
    const highPriorityHours = memberTasks
      .filter((t) => t.status !== 'completed' && (t.priority === 'high' || t.priority === 'critical'))
      .reduce((sum, t) => sum + Math.max(0, t.estimatedHours), 0);

    return {
      memberId: member.id,
      name: member.name,
      availableHours: Math.max(0, member.availableHours),
      assignedEstimatedHours,
      remainingEstimatedHours,
      completedEstimatedHours,
      utilizationPercentage: safePercent(remainingEstimatedHours, member.availableHours),
      highPriorityHours,
      taskCount: memberTasks.length,
    };
  });

  const imbalances: ImbalanceAlert[] = [];
  const now = Date.now();

  for (const m of memberSummaries) {
    if (m.utilizationPercentage > 100) {
      imbalances.push({
        id: `overload-${m.memberId}`,
        severity: 'high',
        description: `${m.name} is overloaded at ${m.utilizationPercentage}% utilization.`,
        affectedId: m.memberId,
        supportingData: `${m.remainingEstimatedHours}h remaining vs ${m.availableHours}h available.`,
        suggestedAction: 'Reassign an unstarted task to a member with available capacity or split a large task.',
      });
    } else if (m.availableHours > 0 && m.utilizationPercentage < 40 && memberSummaries.some((o) => o.utilizationPercentage > 90)) {
      imbalances.push({
        id: `underutilized-${m.memberId}`,
        severity: 'low',
        description: `${m.name} is underutilized at ${m.utilizationPercentage}% while teammates are near capacity.`,
        affectedId: m.memberId,
        supportingData: `${m.remainingEstimatedHours}h remaining vs ${m.availableHours}h available.`,
        suggestedAction: 'Consider assigning an unstarted or unassigned task to balance team effort.',
      });
    }
  }

  for (const task of tasks) {
    if (!task.assigneeId && (task.priority === 'high' || task.priority === 'critical') && task.status !== 'completed') {
      imbalances.push({
        id: `unassigned-${task.id}`,
        severity: 'high',
        description: `High-priority task "${task.title}" is unassigned.`,
        affectedId: task.id,
        supportingData: `Priority: ${task.priority}, Estimate: ${task.estimatedHours}h.`,
        suggestedAction: 'Assign this task to an available team member matching the required skills.',
      });
    }
    if (task.status === 'blocked') {
      imbalances.push({
        id: `blocked-${task.id}`,
        severity: 'medium',
        description: `Task "${task.title}" is currently blocked.`,
        affectedId: task.id,
        supportingData: `Dependencies: ${task.dependsOn.length > 0 ? task.dependsOn.join(', ') : 'none specified'}.`,
        suggestedAction: 'Review blocker cause and coordinate resolution with dependency owners.',
      });
    }
    if (task.deadline && task.status !== 'completed' && Date.parse(task.deadline) < now) {
      imbalances.push({
        id: `overdue-${task.id}`,
        severity: task.priority === 'critical' || task.priority === 'high' ? 'high' : 'medium',
        description: `Task "${task.title}" is overdue.`,
        affectedId: task.id,
        supportingData: `Deadline: ${task.deadline}; progress: ${task.progress ?? 0}%.`,
        suggestedAction: 'Confirm the blocker, reduce scope, or agree a new deadline with the team.',
      });
    }
    if (task.dependsOn.some((dependencyId) => !tasks.some((candidate) => candidate.id === dependencyId))) {
      imbalances.push({
        id: `missing-dependency-${task.id}`,
        severity: 'high',
        description: `Task "${task.title}" depends on a missing task.`,
        affectedId: task.id,
        supportingData: `Unknown dependencies: ${task.dependsOn.filter((id) => !tasks.some((candidate) => candidate.id === id)).join(', ')}.`,
        suggestedAction: 'Add the dependency to this team or remove the stale dependency before scheduling work.',
      });
    }
  }

  // Skill-based allocation recommendations for unassigned active tasks (never auto-assigns)
  const allocations: AllocationRecommendation[] = [];
  for (const task of tasks.filter((t) => !t.assigneeId && t.status !== 'completed')) {
    const reqSkills = new Set(task.requiredSkills.map((s) => s.trim().toLowerCase()).filter(Boolean));
    let best: { member: WorkloadMemberInput; summary: MemberWorkloadSummary; score: number; matched: number } | null = null;

    for (const member of members) {
      const summary = memberSummaries.find((s) => s.memberId === member.id)!;
      const memberSkills = new Set(member.skills.map((s) => s.trim().toLowerCase()));
      const matched = [...reqSkills].filter((s) => memberSkills.has(s)).length;
      const freeCapacity = Math.max(0, summary.availableHours - summary.remainingEstimatedHours);
      const score = matched * 20 + freeCapacity;
      if (!best || score > best.score) {
        best = { member, summary, score, matched };
      }
    }

    if (best) {
      allocations.push({
        taskId: task.id,
        taskTitle: task.title,
        recommendedMemberId: best.member.id,
        recommendedMemberName: best.member.name,
        reason: `Matches ${best.matched}/${reqSkills.size} required skill(s) with ${Math.max(0, best.summary.availableHours - best.summary.remainingEstimatedHours)}h available capacity.`,
      });
    }
  }

  const totalEstimatedHours = tasks.reduce((sum, t) => sum + Math.max(0, t.estimatedHours), 0);
  const totalAvailableHours = members.reduce((sum, m) => sum + Math.max(0, m.availableHours), 0);

  return {
    teamSummary: {
      totalEstimatedHours,
      totalAvailableHours,
      overallUtilizationPercentage: safePercent(
        memberSummaries.reduce((sum, m) => sum + m.remainingEstimatedHours, 0),
        totalAvailableHours
      ),
      unassignedTasks: tasks.filter((t) => !t.assigneeId && t.status !== 'completed').length,
      blockedTasks: tasks.filter((t) => t.status === 'blocked').length,
      overdueTasks: tasks.filter((t) => Boolean(t.deadline) && t.status !== 'completed' && Date.parse(t.deadline as string) < now).length,
      averageSelfReportedHours: (() => {
        const reported = tasks.map((t) => t.selfReportedHours).filter((value): value is number => typeof value === 'number');
        return reported.length ? Math.round((reported.reduce((sum, value) => sum + value, 0) / reported.length) * 10) / 10 : 0;
      })(),
    },
    members: memberSummaries,
    imbalances,
    allocations,
    methodologyNote:
      'Utilization = (Remaining Estimated Hours / Available Working Hours) × 100. All metrics are planning estimates — commits and lines of code are never used to rank individuals.',
    generatedAt: new Date().toISOString(),
  };
}
