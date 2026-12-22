import { useState, useEffect, useMemo } from "react";
import {
  Box,
  Container,
  Grid,
  Typography,
  Chip,
  LinearProgress,
  CircularProgress,
  IconButton,
  Avatar,
  AvatarGroup,
  Tooltip as MuiTooltip,
} from "@mui/material";
import {
  KeyboardArrowLeft,
  KeyboardArrowRight,
  Settings,
  TrendingUp,
  CheckCircle,
  AddTask,
  DirectionsRun,
  FolderOpen,
  TuneRounded,
} from "@mui/icons-material";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  Legend,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import { useTheme as useMUITheme } from "@mui/material/styles";
import Navbar from "@/components/Navbar";
import ActiveProjectsWidget from "@/components/ActiveProjectsWidget";
import ActiveSprintsWidget from "@/components/ActiveSprintsWidget";
import ActionLatencyWidget from "@/components/ActionLatencyWidget";
import {
  WidgetCustomizationModal,
  TeamMemberDetailModal,
  TasksByStatusModal,
  DashboardFilterModal,
  initialDashboardFilters,
  countActiveFilters,
} from "@/components/dashboard";
import type { DashboardFilters } from "@/components/dashboard";
import type { StrategicValue } from "@/components/dashboard";
import { IOSWidget } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { useDashboardConfig } from "@/hooks/useDashboardConfig";
import { WidgetType } from "@/types";

interface TaskStats {
  todo: number;
  in_progress: number;
  review: number;
  done: number;
  blocked: number;
  total: number;
}

type ActivityType =
  | "task_done"
  | "task_created"
  | "sprint_created"
  | "project_created";

interface Activity {
  id: string;
  type: ActivityType;
  label: string;
  name: string;
  time: string;
  created_at: string;
  projectName?: string;
}

const ACTIVITY_CONFIG: Record<
  ActivityType,
  { Icon: React.ComponentType<any>; color: string; bg: string }
> = {
  task_done: {
    Icon: CheckCircle,
    color: "#10b981",
    bg: "rgba(16, 185, 129, 0.1)",
  },
  task_created: {
    Icon: AddTask,
    color: "#6366f1",
    bg: "rgba(99, 102, 241, 0.1)",
  },
  sprint_created: {
    Icon: DirectionsRun,
    color: "#f59e0b",
    bg: "rgba(245, 158, 11, 0.1)",
  },
  project_created: {
    Icon: FolderOpen,
    color: "#8b5cf6",
    bg: "rgba(139, 92, 246, 0.1)",
  },
};

interface ProjectStats {
  total: number;
  active: number;
  completed: number;
  onHold: number;
}

interface TeamMember {
  id: string;
  full_name: string;
  avatar_url?: string;
  tasks_count: number;
  completed_count: number;
}

interface ProductivityData {
  label: string;
  completed: number;
  created: number;
}

type ProductivityPeriod =
  | "week"
  | "month"
  | "quarter"
  | "semester"
  | "year"
  | "triennium"
  | "quinquennium";

const PRODUCTIVITY_PERIODS: {
  key: ProductivityPeriod;
  label: string;
  shortLabel: string;
}[] = [
  { key: "week", label: "Semana", shortLabel: "7D" },
  { key: "month", label: "Mês", shortLabel: "1M" },
  { key: "quarter", label: "Trimestre", shortLabel: "3M" },
  { key: "semester", label: "Semestre", shortLabel: "6M" },
  { key: "year", label: "Ano", shortLabel: "1A" },
  { key: "triennium", label: "Triênio", shortLabel: "3A" },
  { key: "quinquennium", label: "Quinquênio", shortLabel: "5A" },
];

const ACTIVITIES_PER_PAGE = 5;
const TEAM_WORKLOAD_PER_PAGE = 4;

// Inline-only widget types (component-based widgets are handled directly in renderWidget)
const INLINE_WIDGET_TYPES: WidgetType[] = [
  "activityOverview",
  "taskDistribution",
  "recentActivity",
  "productivityTrend",
  "teamWorkload",
];

// Widget grid sizes - widgets that take half width on large screens
const LARGE_WIDGETS: WidgetType[] = ["productivityTrend", "teamWorkload"];

/**
 * Maps a completion percentage (0-100) to a continuous HSL color
 * that flows smoothly from red (0%) through amber/yellow to green (100%).
 * Every single percentage point produces a distinct, perceptibly different hue.
 */
// Per-status gradient stops for the "Status das Tarefas" donut chart.
// light = top/inner highlight, rich = bottom/outer depth, used in SVG linearGradient.
const DONUT_GRADIENTS: Record<string, { light: string; rich: string }> = {
  todo: { light: "#cbd5e1", rich: "#475569" },
  in_progress: { light: "#fde68a", rich: "#d97706" },
  review: { light: "#ddd6fe", rich: "#7c3aed" },
  done: { light: "#6ee7b7", rich: "#059669" },
  blocked: { light: "#fca5a5", rich: "#dc2626" },
};

// Piecewise-linear color stops for the team workload bar.
// Each entry: [progressPct, lightShade, richShade, textColor]
const PROGRESS_COLOR_STOPS: Array<[number, string, string, string]> = [
  [0, "#fca5a5", "#ef4444", "#dc2626"],
  [30, "#fdba74", "#f97316", "#ea580c"],
  [55, "#fcd34d", "#f59e0b", "#d97706"],
  [75, "#86efac", "#22c55e", "#16a34a"],
  [100, "#6ee7b7", "#10b981", "#059669"],
];

function hexToRgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

function lerpHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToRgb(a);
  const [br, bg, bb] = hexToRgb(b);
  return `rgb(${Math.round(ar + (br - ar) * t)},${Math.round(ag + (bg - ag) * t)},${Math.round(ab + (bb - ab) * t)})`;
}

function getProgressStyle(progress: number): {
  gradient: string;
  color: string;
} {
  const p = Math.max(0, Math.min(100, progress));
  const stops = PROGRESS_COLOR_STOPS;

  let lo = stops[0],
    hi = stops[stops.length - 1];
  for (let i = 0; i < stops.length - 1; i++) {
    if (p >= stops[i][0] && p <= stops[i + 1][0]) {
      lo = stops[i];
      hi = stops[i + 1];
      break;
    }
  }

  const range = hi[0] - lo[0];
  const t = range === 0 ? 0 : (p - lo[0]) / range;

  const light = lerpHex(lo[1], hi[1], t);
  const rich = lerpHex(lo[2], hi[2], t);
  const text = lerpHex(lo[3], hi[3], t);

  return {
    gradient: `linear-gradient(90deg, ${light} 0%, ${rich} 100%)`,
    color: text,
  };
}

export default function Dashboard() {
  const { user } = useAuth();
  const { dashboardConfig } = useDashboardConfig();
  const muiTheme = useMUITheme();
  const isDarkMode = muiTheme.palette.mode === "dark";
  const [loading, setLoading] = useState(true);
  const [taskStats, setTaskStats] = useState<TaskStats | null>(null);
  const [projectStats, setProjectStats] = useState<ProjectStats | null>(null);
  const [recentActivities, setRecentActivities] = useState<Activity[]>([]);
  const [activitiesPage, setActivitiesPage] = useState(1);
  const [customizeModalOpen, setCustomizeModalOpen] = useState(false);
  const [productivityData, setProductivityData] = useState<ProductivityData[]>(
    [],
  );
  const [productivityPeriod, setProductivityPeriod] =
    useState<ProductivityPeriod>("week");
  const [productivityLoading, setProductivityLoading] = useState(false);
  const [teamWorkload, setTeamWorkload] = useState<TeamMember[]>([]);
  const [teamWorkloadPage, setTeamWorkloadPage] = useState(1);
  const [selectedMember, setSelectedMember] = useState<TeamMember | null>(null);
  const [memberDetailOpen, setMemberDetailOpen] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState<{
    key: string;
    label: string;
    color: string;
  } | null>(null);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [dashboardFilters, setDashboardFilters] = useState<DashboardFilters>(
    initialDashboardFilters,
  );
  const [filterModalOpen, setFilterModalOpen] = useState(false);
  /** Pre-resolved project IDs from project-level filters (name/status/responsável/participante).
   *  null = no restriction. [] = nothing matches. */
  const [extraProjectIds, setExtraProjectIds] = useState<string[] | null>(null);
  /** Sprint IDs used to compute taskStats — passed to the modal so counts match exactly.
   *  null = no sprint filter applied (all tasks). [] = no sprints matched (zero tasks). */
  const [filterSprintIds, setFilterSprintIds] = useState<string[] | null>(null);
  const [includeNullSprintTasks, setIncludeNullSprintTasks] = useState(false);

  const totalActivitiesPages = Math.ceil(
    recentActivities.length / ACTIVITIES_PER_PAGE,
  );
  const activitiesStartIndex = (activitiesPage - 1) * ACTIVITIES_PER_PAGE;
  const paginatedActivities = recentActivities.slice(
    activitiesStartIndex,
    activitiesStartIndex + ACTIVITIES_PER_PAGE,
  );

  // Sort team workload by tasks_count (descending) and paginate
  const sortedTeamWorkload = useMemo(() => {
    return [...teamWorkload].sort((a, b) => b.tasks_count - a.tasks_count);
  }, [teamWorkload]);

  const totalTeamWorkloadPages = Math.ceil(
    sortedTeamWorkload.length / TEAM_WORKLOAD_PER_PAGE,
  );
  const teamWorkloadStartIndex =
    (teamWorkloadPage - 1) * TEAM_WORKLOAD_PER_PAGE;
  const paginatedTeamWorkload = sortedTeamWorkload.slice(
    teamWorkloadStartIndex,
    teamWorkloadStartIndex + TEAM_WORKLOAD_PER_PAGE,
  );

  // Get visible widgets sorted by order
  const visibleWidgets = useMemo(() => {
    return dashboardConfig.widgets
      .filter((w) => w.visible)
      .sort((a, b) => a.order - b.order);
  }, [dashboardConfig.widgets]);

  // Get grid size for a widget type
  const getWidgetGridSize = (type: WidgetType) => {
    if (LARGE_WIDGETS.includes(type)) {
      return { xs: 12, lg: 6 };
    }
    return { xs: 12, md: 6, lg: 4 };
  };

  // Get user's first name
  const firstName = useMemo(() => {
    const fullName = user?.user_metadata?.full_name || "";
    return fullName.split(" ")[0] || "Usuário";
  }, [user]);

  useEffect(() => {
    fetchDashboardData(dashboardFilters);
  }, [JSON.stringify(dashboardFilters)]);

  // Resolve project-level filter IDs for the component-based widgets
  useEffect(() => {
    resolveProjectLevelFilter(dashboardFilters).then((result) => {
      setExtraProjectIds(result === null ? null : [...result]);
    });
  }, [JSON.stringify(dashboardFilters)]);

  const EMPTY_ID = "00000000-0000-0000-0000-000000000000";

  /**
   * Resolve project IDs for the given strategic filter.
   * "all" → null (no restriction).
   * "yes" → { ids: strategic project ids, includeNull: false }
   * "no"  → { ids: non-strategic project ids, includeNull: true }
   *          (includeNull means: also include sprints/tasks with no project/sprint)
   */
  const resolveStrategicScope = async (
    strategic: StrategicValue,
  ): Promise<{ ids: string[]; includeNull: boolean } | null> => {
    if (strategic === "all") return null;
    const { data } = await supabase
      .from("projects")
      .select("id")
      .eq("strategic_planning", strategic === "yes");
    return {
      ids: (data ?? []).map((p: { id: string }) => p.id),
      includeNull: strategic === "no",
    };
  };

  /**
   * Resolve sprint IDs given teams and strategic scope.
   * Returns null when no restriction applies (fetches everything).
   * For "Não": runs TWO separate queries (non-strategic projects + null project_id)
   * to avoid relying on PostgREST OR syntax with IS NULL.
   */
  const resolveSprintIds = async (
    teamIds: string[],
    scope: { ids: string[]; includeNull: boolean } | null,
  ): Promise<string[] | null> => {
    if (teamIds.length === 0 && !scope) return null; // no restriction at all

    // "Não" case: collect sprint IDs from two sources
    if (scope?.includeNull) {
      const collected: string[] = [];

      // Source 1: sprints whose project IS non-strategic
      if (scope.ids.length > 0) {
        let q = supabase
          .from("sprints")
          .select("id")
          .in("project_id", scope.ids);
        if (teamIds.length > 0) q = q.in("team_id", teamIds);
        const { data } = await q;
        collected.push(...(data ?? []).map((s: any) => s.id));
      }

      // Source 2: sprints with NO project (project_id IS NULL)
      let q2 = supabase.from("sprints").select("id").is("project_id", null);
      if (teamIds.length > 0) q2 = q2.in("team_id", teamIds);
      const { data: nullData } = await q2;
      collected.push(...(nullData ?? []).map((s: any) => s.id));

      return collected;
    }

    // "Sim" or team-only: single query
    let q = supabase.from("sprints").select("id");
    if (teamIds.length > 0) q = q.in("team_id", teamIds);
    if (scope) {
      q =
        scope.ids.length > 0
          ? q.in("project_id", scope.ids)
          : q.in("project_id", [EMPTY_ID]);
    }
    const { data } = await q;
    return (data ?? []).map((s: any) => s.id);
  };

  /** Apply strategic scope to a projects query (filter by id). */
  const applyStrategicToProjects = (
    query: any,
    scope: { ids: string[]; includeNull: boolean } | null,
  ): any => {
    if (!scope) return query;
    return scope.ids.length > 0
      ? query.in("id", scope.ids)
      : query.in("id", [EMPTY_ID]);
  };

  /**
   * Resolve project IDs from the name/status/responsável/participante filters.
   * Returns null when none of those filters are active (= no restriction).
   */
  const resolveProjectLevelFilter = async (
    filters: DashboardFilters,
  ): Promise<Set<string> | null> => {
    const hasFilter =
      filters.projectName ||
      filters.status.length > 0 ||
      filters.responsavelId ||
      filters.participanteId;
    if (!hasFilter) return null;

    let ids: Set<string> | null = null;

    // Name + status (single Supabase query)
    if (filters.projectName || filters.status.length > 0) {
      let q = supabase.from("projects").select("id");
      if (filters.projectName)
        q = (q as any).ilike("name", `%${filters.projectName}%`);
      if (filters.status.length > 0) q = q.in("status", filters.status);
      const { data } = await q;
      ids = new Set((data || []).map((p: any) => p.id));
    }

    // Responsável filter
    if (filters.responsavelId) {
      const { data } = await supabase
        .from("project_members")
        .select("project_id")
        .eq("role", "responsavel")
        .eq("user_id", filters.responsavelId);
      const respSet = new Set((data || []).map((r: any) => r.project_id));
      ids = ids ? new Set([...ids].filter((id) => respSet.has(id))) : respSet;
    }

    // Participante filter
    if (filters.participanteId) {
      const { data } = await supabase
        .from("project_members")
        .select("project_id")
        .eq("user_id", filters.participanteId);
      const partSet = new Set((data || []).map((r: any) => r.project_id));
      ids = ids ? new Set([...ids].filter((id) => partSet.has(id))) : partSet;
    }

    return ids;
  };

  const fetchDashboardData = async (
    filters: DashboardFilters = initialDashboardFilters,
  ) => {
    const teamIds = filters.teamIds;
    const strategic = filters.strategic;

    try {
      setLoading(true);

      const strategicScope = await resolveStrategicScope(strategic);
      const projectLevelIds = await resolveProjectLevelFilter(filters);

      // Merge strategic scope + project-level filter into one final scope
      let mergedScope = strategicScope;
      if (projectLevelIds !== null) {
        if (strategicScope === null) {
          mergedScope = { ids: [...projectLevelIds], includeNull: false };
        } else {
          mergedScope = {
            ids: strategicScope.ids.filter((id) => projectLevelIds.has(id)),
            includeNull: false, // specific project filter disables null-sprint fallback
          };
        }
      }

      const sprintIds = await resolveSprintIds(teamIds, mergedScope);

      // Include null-sprint tasks only when strategic="no", no team filter, and no project-level filter
      const includeNullSprintTasks =
        strategicScope?.includeNull === true &&
        teamIds.length === 0 &&
        projectLevelIds === null;

      // Store sprint filter state so TasksByStatusModal uses the same filter
      setFilterSprintIds(sprintIds);
      setIncludeNullSprintTasks(includeNullSprintTasks);

      // Fetch tasks
      let tasksQuery = supabase
        .from("tasks")
        .select("status, assigned_to, created_at, sprint_id");

      if (sprintIds !== null) {
        if (sprintIds.length > 0) {
          tasksQuery = includeNullSprintTasks
            ? tasksQuery.or(
                `sprint_id.is.null,sprint_id.in.(${sprintIds.join(",")})`,
              )
            : tasksQuery.in("sprint_id", sprintIds);
        } else if (includeNullSprintTasks) {
          tasksQuery = tasksQuery.is("sprint_id", null);
        } else {
          tasksQuery = tasksQuery.in("sprint_id", [EMPTY_ID]);
        }
      }

      const { data: tasks, error: tasksError } = await tasksQuery;

      if (tasksError) throw tasksError;

      const stats: TaskStats = {
        todo: tasks?.filter((t) => t.status === "todo").length || 0,
        in_progress:
          tasks?.filter((t) => t.status === "in-progress").length || 0,
        review: tasks?.filter((t) => t.status === "review").length || 0,
        done: tasks?.filter((t) => t.status === "done").length || 0,
        blocked: tasks?.filter((t) => t.status === "blocked").length || 0,
        total: tasks?.length || 0,
      };

      setTaskStats(stats);

      // Fetch project stats (scoped to merged filter)
      let projectsQuery = supabase.from("projects").select("id, status");
      projectsQuery = applyStrategicToProjects(projectsQuery, mergedScope);
      if (teamIds.length > 0) {
        // Union of: projects via sprints + projects explicitly linked via project_teams
        const [{ data: sprintProjects }, { data: ptProjects }] =
          await Promise.all([
            supabase
              .from("sprints")
              .select("project_id")
              .in("team_id", teamIds)
              .not("project_id", "is", null),
            supabase
              .from("project_teams")
              .select("project_id")
              .in("team_id", teamIds),
          ]);
        const teamProjectIds = [
          ...new Set(
            [
              ...(sprintProjects ?? []).map((s: any) => s.project_id),
              ...(ptProjects ?? []).map((pt: any) => pt.project_id),
            ].filter(Boolean),
          ),
        ];
        projectsQuery =
          teamProjectIds.length > 0
            ? projectsQuery.in("id", teamProjectIds)
            : projectsQuery.in("id", [EMPTY_ID]);
      }
      const { data: projects, error: projectsError } = await projectsQuery;

      if (projectsError) throw projectsError;

      const pStats: ProjectStats = {
        total: projects?.length || 0,
        active: projects?.filter((p) => p.status === "active").length || 0,
        completed:
          projects?.filter((p) => p.status === "completed").length || 0,
        onHold: projects?.filter((p) => p.status === "on-hold").length || 0,
      };

      setProjectStats(pStats);

      // Fetch team workload: when teams are selected, union all members across those teams
      let profileIds: string[] = [];
      if (teamIds.length > 0) {
        const { data: teamMembersData } = await supabase
          .from("team_members")
          .select("user_id")
          .in("team_id", teamIds);
        profileIds = [
          ...new Set((teamMembersData ?? []).map((m: any) => m.user_id)),
        ];
      } else if (tasks && tasks.length > 0) {
        profileIds = [
          ...new Set(
            tasks
              .map((t: any) => t.assigned_to)
              .filter((id): id is string => id !== null && id !== undefined),
          ),
        ];
      }

      if (profileIds.length > 0) {
        const { data: profiles, error: profilesError } = await supabase
          .from("profiles")
          .select("id, full_name, avatar_url")
          .in("id", profileIds);

        if (!profilesError && profiles) {
          const workloadData: TeamMember[] = profiles.map((profile) => {
            const memberTasks = (tasks ?? []).filter(
              (t: any) => t.assigned_to === profile.id,
            );
            return {
              id: profile.id,
              full_name: profile.full_name,
              avatar_url: profile.avatar_url,
              tasks_count: memberTasks.length,
              completed_count: memberTasks.filter(
                (t: any) => t.status === "done",
              ).length,
            };
          });
          setTeamWorkload(workloadData);
        }
      } else {
        setTeamWorkload([]);
      }

      // Fetch recent activities (scoped to team and/or strategic filter)
      let activityTasksQuery = supabase
        .from("tasks")
        .select(
          "id, title, status, project_id, sprint_id, created_at, updated_at",
        )
        .order("updated_at", { ascending: false })
        .limit(15);
      let activitySprintsQuery = supabase
        .from("sprints")
        .select("id, name, project_id, created_at")
        .order("created_at", { ascending: false })
        .limit(8);
      let activityProjectsQuery = supabase
        .from("projects")
        .select("id, name, created_at")
        .order("created_at", { ascending: false })
        .limit(8);
      if (sprintIds !== null) {
        if (sprintIds.length > 0) {
          activityTasksQuery = includeNullSprintTasks
            ? activityTasksQuery.or(
                `sprint_id.is.null,sprint_id.in.(${sprintIds.join(",")})`,
              )
            : activityTasksQuery.in("sprint_id", sprintIds);
          activitySprintsQuery = activitySprintsQuery.in("id", sprintIds);
        } else if (includeNullSprintTasks) {
          activityTasksQuery = activityTasksQuery.is("sprint_id", null);
          activitySprintsQuery = activitySprintsQuery.in("id", [EMPTY_ID]);
        } else {
          activityTasksQuery = activityTasksQuery.in("sprint_id", [EMPTY_ID]);
          activitySprintsQuery = activitySprintsQuery.in("id", [EMPTY_ID]);
        }
      }
      activityProjectsQuery = applyStrategicToProjects(
        activityProjectsQuery,
        mergedScope,
      );
      const [tasksRes, sprintsRes2, projectsRes2] = await Promise.all([
        activityTasksQuery,
        activitySprintsQuery,
        activityProjectsQuery,
      ]);

      // Batch-resolve project names for tasks and sprints
      const activityProjectIds = [
        ...new Set([
          ...(tasksRes.data || []).map((t) => t.project_id).filter(Boolean),
          ...(sprintsRes2.data || []).map((s) => s.project_id).filter(Boolean),
        ]),
      ];
      const projectNameMap: Record<string, string> = {};
      if (activityProjectIds.length > 0) {
        const { data: projectNames } = await supabase
          .from("projects")
          .select("id, name")
          .in("id", activityProjectIds);
        projectNames?.forEach((p) => {
          projectNameMap[p.id] = p.name;
        });
      }

      const activities: Activity[] = [];

      tasksRes.data?.forEach((task) => {
        if (task.status === "done") {
          activities.push({
            id: `task-done-${task.id}`,
            type: "task_done",
            label: "Tarefa concluída",
            name: task.title,
            time: formatTimeAgo(task.updated_at || task.created_at),
            created_at: task.updated_at || task.created_at,
            projectName: task.project_id
              ? projectNameMap[task.project_id]
              : undefined,
          });
        } else {
          activities.push({
            id: `task-created-${task.id}`,
            type: "task_created",
            label: "Tarefa criada",
            name: task.title,
            time: formatTimeAgo(task.created_at),
            created_at: task.created_at,
            projectName: task.project_id
              ? projectNameMap[task.project_id]
              : undefined,
          });
        }
      });

      sprintsRes2.data?.forEach((sprint) => {
        activities.push({
          id: `sprint-${sprint.id}`,
          type: "sprint_created",
          label: "Sprint criado",
          name: sprint.name,
          time: formatTimeAgo(sprint.created_at),
          created_at: sprint.created_at,
          projectName: sprint.project_id
            ? projectNameMap[sprint.project_id]
            : undefined,
        });
      });

      projectsRes2.data?.forEach((project) => {
        activities.push({
          id: `project-${project.id}`,
          type: "project_created",
          label: "Projeto criado",
          name: project.name,
          time: formatTimeAgo(project.created_at),
          created_at: project.created_at,
        });
      });

      activities.sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
      setRecentActivities(activities.slice(0, 20));
    } catch (error) {
      console.error("Error fetching dashboard data:", error);
    } finally {
      setLoading(false);
    }
  };

  // Fetch productivity data based on selected period
  const fetchProductivityData = async (
    period: ProductivityPeriod,
    filters: DashboardFilters = initialDashboardFilters,
  ) => {
    const teamIds = filters.teamIds;
    const strategic = filters.strategic;
    setProductivityLoading(true);
    try {
      const now = new Date();
      let startDate: Date;
      let intervals: { start: Date; end: Date; label: string }[] = [];

      const dayNames = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
      const monthNames = [
        "Jan",
        "Fev",
        "Mar",
        "Abr",
        "Mai",
        "Jun",
        "Jul",
        "Ago",
        "Set",
        "Out",
        "Nov",
        "Dez",
      ];

      switch (period) {
        case "week":
          // Last 7 days
          startDate = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
          for (let i = 6; i >= 0; i--) {
            const date = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
            const dayStart = new Date(date);
            dayStart.setHours(0, 0, 0, 0);
            const dayEnd = new Date(date);
            dayEnd.setHours(23, 59, 59, 999);
            intervals.push({
              start: dayStart,
              end: dayEnd,
              label: dayNames[date.getDay()],
            });
          }
          break;

        case "month":
          // Last 30 days, grouped by week
          startDate = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
          for (let i = 4; i >= 0; i--) {
            const weekEnd = new Date(
              now.getTime() - i * 7 * 24 * 60 * 60 * 1000,
            );
            const weekStart = new Date(
              weekEnd.getTime() - 7 * 24 * 60 * 60 * 1000,
            );
            weekStart.setHours(0, 0, 0, 0);
            weekEnd.setHours(23, 59, 59, 999);
            const weekLabel = `${weekStart.getDate()}/${weekStart.getMonth() + 1}`;
            intervals.push({
              start: weekStart,
              end: weekEnd,
              label: weekLabel,
            });
          }
          break;

        case "quarter":
          // Last 3 months, grouped by week
          startDate = new Date(now);
          startDate.setMonth(startDate.getMonth() - 3);
          for (let i = 11; i >= 0; i--) {
            const weekEnd = new Date(
              now.getTime() - i * 7 * 24 * 60 * 60 * 1000,
            );
            const weekStart = new Date(
              weekEnd.getTime() - 7 * 24 * 60 * 60 * 1000,
            );
            weekStart.setHours(0, 0, 0, 0);
            weekEnd.setHours(23, 59, 59, 999);
            const weekLabel = `${weekStart.getDate()}/${weekStart.getMonth() + 1}`;
            intervals.push({
              start: weekStart,
              end: weekEnd,
              label: weekLabel,
            });
          }
          break;

        case "semester":
          // Last 6 months, grouped by month
          startDate = new Date(now);
          startDate.setMonth(startDate.getMonth() - 6);
          for (let i = 5; i >= 0; i--) {
            const monthDate = new Date(now);
            monthDate.setMonth(monthDate.getMonth() - i);
            const monthStart = new Date(
              monthDate.getFullYear(),
              monthDate.getMonth(),
              1,
            );
            const monthEnd = new Date(
              monthDate.getFullYear(),
              monthDate.getMonth() + 1,
              0,
              23,
              59,
              59,
              999,
            );
            intervals.push({
              start: monthStart,
              end: monthEnd,
              label: monthNames[monthDate.getMonth()],
            });
          }
          break;

        case "year":
          // Last 12 months, grouped by month
          startDate = new Date(now);
          startDate.setFullYear(startDate.getFullYear() - 1);
          for (let i = 11; i >= 0; i--) {
            const monthDate = new Date(now);
            monthDate.setMonth(monthDate.getMonth() - i);
            const monthStart = new Date(
              monthDate.getFullYear(),
              monthDate.getMonth(),
              1,
            );
            const monthEnd = new Date(
              monthDate.getFullYear(),
              monthDate.getMonth() + 1,
              0,
              23,
              59,
              59,
              999,
            );
            intervals.push({
              start: monthStart,
              end: monthEnd,
              label: monthNames[monthDate.getMonth()],
            });
          }
          break;

        case "triennium":
          // Last 3 years, grouped by quarter
          startDate = new Date(now);
          startDate.setFullYear(startDate.getFullYear() - 3);
          for (let i = 11; i >= 0; i--) {
            const quarterDate = new Date(now);
            quarterDate.setMonth(quarterDate.getMonth() - i * 3);
            const quarterStart = new Date(
              quarterDate.getFullYear(),
              Math.floor(quarterDate.getMonth() / 3) * 3,
              1,
            );
            const quarterEnd = new Date(
              quarterDate.getFullYear(),
              Math.floor(quarterDate.getMonth() / 3) * 3 + 3,
              0,
              23,
              59,
              59,
              999,
            );
            const quarterNum = Math.floor(quarterStart.getMonth() / 3) + 1;
            intervals.push({
              start: quarterStart,
              end: quarterEnd,
              label: `T${quarterNum}/${quarterStart.getFullYear().toString().slice(-2)}`,
            });
          }
          break;

        case "quinquennium":
          // Last 5 years, grouped by semester
          startDate = new Date(now);
          startDate.setFullYear(startDate.getFullYear() - 5);
          for (let i = 9; i >= 0; i--) {
            const semesterDate = new Date(now);
            semesterDate.setMonth(semesterDate.getMonth() - i * 6);
            const semesterStart = new Date(
              semesterDate.getFullYear(),
              Math.floor(semesterDate.getMonth() / 6) * 6,
              1,
            );
            const semesterEnd = new Date(
              semesterDate.getFullYear(),
              Math.floor(semesterDate.getMonth() / 6) * 6 + 6,
              0,
              23,
              59,
              59,
              999,
            );
            const semesterNum = Math.floor(semesterStart.getMonth() / 6) + 1;
            intervals.push({
              start: semesterStart,
              end: semesterEnd,
              label: `S${semesterNum}/${semesterStart.getFullYear().toString().slice(-2)}`,
            });
          }
          break;
      }

      // Fetch tasks for the entire period (scoped to teams and/or filters)
      const prodScope = await resolveStrategicScope(strategic);
      const prodProjectLevelIds = await resolveProjectLevelFilter(filters);
      let prodMergedScope = prodScope;
      if (prodProjectLevelIds !== null) {
        if (prodScope === null) {
          prodMergedScope = {
            ids: [...prodProjectLevelIds],
            includeNull: false,
          };
        } else {
          prodMergedScope = {
            ids: prodScope.ids.filter((id) => prodProjectLevelIds.has(id)),
            includeNull: false,
          };
        }
      }
      const prodSprintIds = await resolveSprintIds(teamIds, prodMergedScope);
      const includeNullSprintTasks =
        prodScope?.includeNull === true &&
        teamIds.length === 0 &&
        prodProjectLevelIds === null;

      let prodQuery = supabase
        .from("tasks")
        .select("status, created_at, updated_at, sprint_id")
        .gte("created_at", startDate.toISOString());

      if (prodSprintIds !== null) {
        if (prodSprintIds.length > 0) {
          prodQuery = includeNullSprintTasks
            ? prodQuery.or(
                `sprint_id.is.null,sprint_id.in.(${prodSprintIds.join(",")})`,
              )
            : prodQuery.in("sprint_id", prodSprintIds);
        } else if (includeNullSprintTasks) {
          prodQuery = prodQuery.is("sprint_id", null);
        } else {
          prodQuery = prodQuery.in("sprint_id", [EMPTY_ID]);
        }
      }
      const { data: tasks, error } = await prodQuery;

      if (error) throw error;

      // Process tasks into intervals
      const data: ProductivityData[] = intervals.map((interval) => {
        const created =
          tasks?.filter((t) => {
            const createdAt = new Date(t.created_at);
            return createdAt >= interval.start && createdAt <= interval.end;
          }).length || 0;

        const completed =
          tasks?.filter((t) => {
            if (t.status !== "done") return false;
            const updatedAt = new Date(t.updated_at);
            return updatedAt >= interval.start && updatedAt <= interval.end;
          }).length || 0;

        return { label: interval.label, created, completed };
      });

      setProductivityData(data);
    } catch (error) {
      console.error("Error fetching productivity data:", error);
    } finally {
      setProductivityLoading(false);
    }
  };

  // Fetch productivity data when period or filters change
  useEffect(() => {
    fetchProductivityData(productivityPeriod, dashboardFilters);
  }, [productivityPeriod, JSON.stringify(dashboardFilters)]);

  const formatTimeAgo = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 60)
      return `há ${diffMins} ${diffMins === 1 ? "minuto" : "minutos"}`;
    if (diffHours < 24)
      return `há ${diffHours} ${diffHours === 1 ? "hora" : "horas"}`;
    return `há ${diffDays} ${diffDays === 1 ? "dia" : "dias"}`;
  };

  const calculateProgress = () => {
    if (!taskStats || taskStats.total === 0) return 0;
    return Math.round((taskStats.done / taskStats.total) * 100);
  };

  // Generate summary text
  const summaryText = useMemo(() => {
    if (!projectStats) return "";
    const parts: string[] = [];
    if (projectStats.completed > 0)
      parts.push(`${projectStats.completed} projetos concluídos`);
    if (projectStats.active > 0)
      parts.push(`${projectStats.active} projetos ativos`);
    if (projectStats.onHold > 0) parts.push(`${projectStats.onHold} em espera`);
    return parts.join(" · ") || "Nenhum projeto ainda";
  }, [projectStats]);

  // Get initials from name
  const getInitials = (name: string) => {
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  // Handle member click to open detail modal
  const handleMemberClick = (member: TeamMember) => {
    setSelectedMember(member);
    setMemberDetailOpen(true);
  };

  // Handle status click to open tasks modal
  const handleStatusClick = (
    statusKey: string,
    label: string,
    color: string,
  ) => {
    setSelectedStatus({ key: statusKey, label, color });
    setStatusModalOpen(true);
  };

  // Render a widget by type
  const renderWidget = (type: WidgetType) => {
    // Component-based widgets — receive teamId so they react to the filter
    switch (type) {
      case "activeProjects":
        return (
          <ActiveProjectsWidget
            teamIds={dashboardFilters.teamIds}
            strategicFilter={dashboardFilters.strategic}
            extraProjectIds={extraProjectIds}
          />
        );
      case "activeSprints":
        return (
          <ActiveSprintsWidget
            teamIds={dashboardFilters.teamIds}
            strategicFilter={dashboardFilters.strategic}
            extraProjectIds={extraProjectIds}
          />
        );
      case "actionLatency":
        return (
          <ActionLatencyWidget
            teamIds={dashboardFilters.teamIds}
            strategicFilter={dashboardFilters.strategic}
            extraProjectIds={extraProjectIds}
          />
        );
      default:
        break;
    }

    if (!INLINE_WIDGET_TYPES.includes(type)) return null;

    // Inline widgets
    switch (type) {
      case "productivityTrend": {
        const currentPeriodConfig = PRODUCTIVITY_PERIODS.find(
          (p) => p.key === productivityPeriod,
        );
        return (
          <IOSWidget accentColor="#10b981">
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                mb: 2,
                flexWrap: "wrap",
                gap: 1,
              }}
            >
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <Typography variant="h6" fontWeight={700}>
                  Produtividade
                </Typography>
                <Chip
                  icon={<TrendingUp sx={{ fontSize: 14 }} />}
                  label={currentPeriodConfig?.label || "Semana"}
                  size="small"
                  sx={{
                    bgcolor: "rgba(16, 185, 129, 0.1)",
                    color: "#059669",
                    fontWeight: 600,
                    fontSize: "0.7rem",
                    height: 24,
                    "& .MuiChip-icon": { color: "#059669" },
                    "& .MuiChip-label": { px: 1 },
                  }}
                />
              </Box>
              <Box
                sx={{
                  display: "flex",
                  gap: 0.5,
                  bgcolor: isDarkMode
                    ? "rgba(255,255,255,0.05)"
                    : "rgba(0,0,0,0.04)",
                  borderRadius: 2,
                  p: 0.5,
                }}
              >
                {PRODUCTIVITY_PERIODS.map((period) => (
                  <Box
                    key={period.key}
                    onClick={() => setProductivityPeriod(period.key)}
                    sx={{
                      px: 1.5,
                      py: 0.5,
                      borderRadius: 1.5,
                      cursor: "pointer",
                      transition: "all 0.2s ease",
                      bgcolor:
                        productivityPeriod === period.key
                          ? "#10b981"
                          : "transparent",
                      color:
                        productivityPeriod === period.key
                          ? "white"
                          : isDarkMode
                            ? "#94a3b8"
                            : "#6b7280",
                      fontWeight: productivityPeriod === period.key ? 600 : 500,
                      fontSize: "0.7rem",
                      "&:hover": {
                        bgcolor:
                          productivityPeriod === period.key
                            ? "#10b981"
                            : isDarkMode
                              ? "rgba(255,255,255,0.1)"
                              : "rgba(0,0,0,0.08)",
                      },
                    }}
                  >
                    {period.shortLabel}
                  </Box>
                ))}
              </Box>
            </Box>

            {productivityLoading || loading ? (
              <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
                <CircularProgress size={32} sx={{ color: "#10b981" }} />
              </Box>
            ) : (
              <Box sx={{ height: 250 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={productivityData}>
                    <defs>
                      {/* Stroke gradients — horizontal, light shade → rich shade */}
                      <linearGradient
                        id="prod-completed-stroke"
                        x1="0"
                        y1="0"
                        x2="1"
                        y2="0"
                      >
                        <stop offset="0%" stopColor="#6ee7b7" />
                        <stop offset="100%" stopColor="#059669" />
                      </linearGradient>
                      <linearGradient
                        id="prod-created-stroke"
                        x1="0"
                        y1="0"
                        x2="1"
                        y2="0"
                      >
                        <stop offset="0%" stopColor="#a5b4fc" />
                        <stop offset="100%" stopColor="#4f46e5" />
                      </linearGradient>
                      {/* Fill gradients — vertical, semi-transparent area under each line */}
                      <linearGradient
                        id="prod-completed-fill"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          stopColor="#10b981"
                          stopOpacity={0.18}
                        />
                        <stop
                          offset="100%"
                          stopColor="#10b981"
                          stopOpacity={0}
                        />
                      </linearGradient>
                      <linearGradient
                        id="prod-created-fill"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          stopColor="#6366f1"
                          stopOpacity={0.15}
                        />
                        <stop
                          offset="100%"
                          stopColor="#6366f1"
                          stopOpacity={0}
                        />
                      </linearGradient>
                    </defs>

                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={
                        isDarkMode
                          ? "rgba(255,255,255,0.08)"
                          : "rgba(0,0,0,0.06)"
                      }
                    />
                    <XAxis
                      dataKey="label"
                      axisLine={false}
                      tickLine={false}
                      tick={{
                        fill: isDarkMode ? "#94a3b8" : "#6b7280",
                        fontSize: 11,
                      }}
                      interval={
                        productivityPeriod === "year" ||
                        productivityPeriod === "triennium" ||
                        productivityPeriod === "quinquennium"
                          ? 1
                          : 0
                      }
                      angle={
                        productivityPeriod === "quarter" ||
                        productivityPeriod === "triennium" ||
                        productivityPeriod === "quinquennium"
                          ? -45
                          : 0
                      }
                      textAnchor={
                        productivityPeriod === "quarter" ||
                        productivityPeriod === "triennium" ||
                        productivityPeriod === "quinquennium"
                          ? "end"
                          : "middle"
                      }
                      height={
                        productivityPeriod === "quarter" ||
                        productivityPeriod === "triennium" ||
                        productivityPeriod === "quinquennium"
                          ? 50
                          : 30
                      }
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{
                        fill: isDarkMode ? "#94a3b8" : "#6b7280",
                        fontSize: 12,
                      }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: isDarkMode ? "#1e293b" : "#ffffff",
                        border: isDarkMode
                          ? "1px solid rgba(255,255,255,0.1)"
                          : "1px solid rgba(0,0,0,0.08)",
                        borderRadius: 12,
                        boxShadow: isDarkMode
                          ? "0 10px 25px rgba(0,0,0,0.4)"
                          : "0 10px 25px rgba(0,0,0,0.1)",
                        padding: "12px 16px",
                        color: isDarkMode ? "#f1f5f9" : "#1e293b",
                      }}
                      formatter={(value, name) => [
                        value,
                        name === "completed" ? "Concluídas" : "Criadas",
                      ]}
                    />
                    {/* Custom legend with mini gradient bars — same glass style as donut legend */}
                    <Legend
                      content={() => (
                        <Box
                          sx={{
                            display: "flex",
                            justifyContent: "center",
                            gap: 3,
                            mt: 1,
                          }}
                        >
                          {[
                            {
                              label: "Concluídas",
                              gradient:
                                "linear-gradient(90deg, #6ee7b7 0%, #059669 100%)",
                              fill: "rgba(16,185,129,0.15)",
                            },
                            {
                              label: "Criadas",
                              gradient:
                                "linear-gradient(90deg, #a5b4fc 0%, #4f46e5 100%)",
                              fill: "rgba(99,102,241,0.12)",
                            },
                          ].map(({ label, gradient, fill }) => (
                            <Box
                              key={label}
                              sx={{
                                display: "flex",
                                alignItems: "center",
                                gap: 0.75,
                                px: 1.5,
                                py: 0.4,
                                borderRadius: 2,
                                bgcolor: fill,
                              }}
                            >
                              <Box
                                sx={{
                                  width: 20,
                                  height: 3,
                                  borderRadius: 2,
                                  background: gradient,
                                  boxShadow: `0 1px 3px ${fill}`,
                                }}
                              />
                              <Typography
                                variant="caption"
                                sx={{
                                  color: isDarkMode ? "#94a3b8" : "#4b5563",
                                  fontWeight: 600,
                                  fontSize: "0.72rem",
                                }}
                              >
                                {label}
                              </Typography>
                            </Box>
                          ))}
                        </Box>
                      )}
                    />

                    <Area
                      type="monotone"
                      dataKey="completed"
                      stroke="url(#prod-completed-stroke)"
                      strokeWidth={2.5}
                      fill="url(#prod-completed-fill)"
                      fillOpacity={1}
                      dot={{
                        fill: "#059669",
                        stroke: "#fff",
                        strokeWidth: 1.5,
                        r:
                          productivityPeriod === "triennium" ||
                          productivityPeriod === "year" ||
                          productivityPeriod === "quinquennium"
                            ? 3
                            : 4,
                      }}
                      activeDot={{
                        r: 6,
                        fill: "#059669",
                        stroke: "#fff",
                        strokeWidth: 2,
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="created"
                      stroke="url(#prod-created-stroke)"
                      strokeWidth={2.5}
                      fill="url(#prod-created-fill)"
                      fillOpacity={1}
                      dot={{
                        fill: "#4f46e5",
                        stroke: "#fff",
                        strokeWidth: 1.5,
                        r:
                          productivityPeriod === "triennium" ||
                          productivityPeriod === "year" ||
                          productivityPeriod === "quinquennium"
                            ? 3
                            : 4,
                      }}
                      activeDot={{
                        r: 6,
                        fill: "#4f46e5",
                        stroke: "#fff",
                        strokeWidth: 2,
                      }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </Box>
            )}
          </IOSWidget>
        );
      }

      case "teamWorkload":
        return (
          <IOSWidget accentColor="#7c3aed">
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                mb: 2,
              }}
            >
              <Typography variant="h6" fontWeight={700}>
                Carga de Trabalho
              </Typography>
              <AvatarGroup
                max={4}
                sx={{
                  "& .MuiAvatar-root": {
                    width: 28,
                    height: 28,
                    fontSize: "0.75rem",
                    fontWeight: 600,
                    border: "2px solid white",
                  },
                }}
              >
                {teamWorkload.map((member) => (
                  <Avatar
                    key={member.id}
                    src={member.avatar_url}
                    alt={member.full_name}
                    sx={{ bgcolor: "#7c3aed" }}
                  >
                    {getInitials(member.full_name)}
                  </Avatar>
                ))}
              </AvatarGroup>
            </Box>

            {loading ? (
              <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
                <CircularProgress />
              </Box>
            ) : sortedTeamWorkload.length > 0 ? (
              <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
                {paginatedTeamWorkload.map((member) => {
                  const progress =
                    member.tasks_count > 0
                      ? Math.round(
                          (member.completed_count / member.tasks_count) * 100,
                        )
                      : 0;

                  return (
                    <Box
                      key={member.id}
                      onClick={() => handleMemberClick(member)}
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 2,
                        p: 1,
                        mx: -1,
                        borderRadius: 2,
                        cursor: "pointer",
                        transition: "all 0.2s ease",
                        "&:hover": {
                          bgcolor: "rgba(124, 58, 237, 0.06)",
                          transform: "translateX(4px)",
                        },
                      }}
                    >
                      <MuiTooltip
                        title={`Ver detalhes de ${member.full_name}`}
                        arrow
                      >
                        <Avatar
                          src={member.avatar_url}
                          sx={{
                            width: 40,
                            height: 40,
                            bgcolor: "#7c3aed",
                            border: "2px solid",
                            borderColor: "rgba(124, 58, 237, 0.2)",
                            fontSize: "0.875rem",
                            fontWeight: 600,
                            transition: "all 0.2s ease",
                            "&:hover": {
                              borderColor: "#7c3aed",
                              transform: "scale(1.05)",
                            },
                          }}
                        >
                          {getInitials(member.full_name)}
                        </Avatar>
                      </MuiTooltip>
                      <Box sx={{ flex: 1 }}>
                        <Box
                          sx={{
                            display: "flex",
                            justifyContent: "space-between",
                            mb: 0.5,
                          }}
                        >
                          <Typography
                            variant="body2"
                            fontWeight={600}
                            noWrap
                            sx={{ maxWidth: 150 }}
                          >
                            {member.full_name.split(" ")[0]}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {member.completed_count}/{member.tasks_count}{" "}
                            tarefas
                          </Typography>
                        </Box>
                        {/* Custom glossy progress bar */}
                        <Box
                          sx={{
                            position: "relative",
                            height: 8,
                            borderRadius: 4,
                            bgcolor: "rgba(0,0,0,0.07)",
                            overflow: "hidden",
                          }}
                        >
                          <Box
                            sx={{
                              position: "absolute",
                              inset: 0,
                              right: "auto",
                              width: `${progress}%`,
                              borderRadius: 4,
                              background: getProgressStyle(progress).gradient,
                              transition:
                                "width 0.6s cubic-bezier(0.4, 0, 0.2, 1)",
                              "&::after": {
                                content: '""',
                                position: "absolute",
                                inset: 0,
                                borderRadius: "inherit",
                                background:
                                  "linear-gradient(to bottom, rgba(255,255,255,0.30) 0%, transparent 55%)",
                                pointerEvents: "none",
                              },
                            }}
                          />
                        </Box>
                      </Box>
                      <Typography
                        variant="caption"
                        fontWeight={700}
                        sx={{
                          color: getProgressStyle(progress).color,
                          minWidth: 36,
                          textAlign: "right",
                        }}
                      >
                        {progress}%
                      </Typography>
                    </Box>
                  );
                })}

                {/* Pagination Controls */}
                {totalTeamWorkloadPages > 1 && (
                  <Box
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 1,
                      mt: 2,
                      pt: 2,
                      borderTop: "1px solid",
                      borderColor: "rgba(124, 58, 237, 0.1)",
                    }}
                  >
                    <IconButton
                      size="small"
                      onClick={() =>
                        setTeamWorkloadPage((prev) => Math.max(1, prev - 1))
                      }
                      disabled={teamWorkloadPage === 1}
                      sx={{
                        bgcolor: "rgba(124, 58, 237, 0.1)",
                        "&:hover": { bgcolor: "rgba(124, 58, 237, 0.2)" },
                        "&.Mui-disabled": {
                          bgcolor: "rgba(124, 58, 237, 0.05)",
                        },
                      }}
                    >
                      <KeyboardArrowLeft
                        sx={{
                          color:
                            teamWorkloadPage === 1
                              ? "text.disabled"
                              : "#7c3aed",
                        }}
                      />
                    </IconButton>
                    <Typography
                      variant="caption"
                      fontWeight={600}
                      sx={{
                        color: "#7c3aed",
                        minWidth: 60,
                        textAlign: "center",
                      }}
                    >
                      {teamWorkloadPage} / {totalTeamWorkloadPages}
                    </Typography>
                    <IconButton
                      size="small"
                      onClick={() =>
                        setTeamWorkloadPage((prev) =>
                          Math.min(totalTeamWorkloadPages, prev + 1),
                        )
                      }
                      disabled={teamWorkloadPage === totalTeamWorkloadPages}
                      sx={{
                        bgcolor: "rgba(124, 58, 237, 0.1)",
                        "&:hover": { bgcolor: "rgba(124, 58, 237, 0.2)" },
                        "&.Mui-disabled": {
                          bgcolor: "rgba(124, 58, 237, 0.05)",
                        },
                      }}
                    >
                      <KeyboardArrowRight
                        sx={{
                          color:
                            teamWorkloadPage === totalTeamWorkloadPages
                              ? "text.disabled"
                              : "#7c3aed",
                        }}
                      />
                    </IconButton>
                  </Box>
                )}
              </Box>
            ) : (
              <Box sx={{ textAlign: "center", py: 4 }}>
                <Typography variant="body2" color="text.secondary">
                  Nenhuma tarefa atribuída
                </Typography>
              </Box>
            )}
          </IOSWidget>
        );

      case "activityOverview":
        return (
          <IOSWidget accentColor="#6366f1">
            <Typography variant="h6" fontWeight={700} sx={{ mb: 2 }}>
              Visão Geral
            </Typography>

            {loading ? (
              <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
                <CircularProgress />
              </Box>
            ) : taskStats && taskStats.total > 0 ? (
              <Box>
                <Box sx={{ mb: 3 }}>
                  <Box
                    sx={{
                      display: "flex",
                      justifyContent: "space-between",
                      mb: 1,
                    }}
                  >
                    <Typography variant="body2" color="text.secondary">
                      Progresso Geral
                    </Typography>
                    <Typography variant="body2" fontWeight={600}>
                      {taskStats.done}/{taskStats.total}
                    </Typography>
                  </Box>
                  <LinearProgress
                    variant="determinate"
                    value={calculateProgress()}
                    sx={{ height: 8, borderRadius: 4 }}
                  />
                </Box>

                <Grid container spacing={1.5}>
                  {[
                    {
                      key: "todo",
                      label: "A Fazer",
                      value: taskStats.todo,
                      color: "#6b7280",
                    },
                    {
                      key: "in-progress",
                      label: "Em Progresso",
                      value: taskStats.in_progress,
                      color: "#f59e0b",
                    },
                    {
                      key: "review",
                      label: "Em Revisão",
                      value: taskStats.review,
                      color: "#8b5cf6",
                    },
                    {
                      key: "done",
                      label: "Concluído",
                      value: taskStats.done,
                      color: "#10b981",
                    },
                    {
                      key: "blocked",
                      label: "Bloqueado",
                      value: taskStats.blocked,
                      color: "#ef4444",
                    },
                  ].map((stat) => (
                    <Grid item xs={6} key={stat.label}>
                      <Box
                        onClick={() =>
                          stat.value > 0 &&
                          handleStatusClick(stat.key, stat.label, stat.color)
                        }
                        sx={{
                          p: 1.5,
                          borderRadius: 2,
                          bgcolor: `${stat.color}08`,
                          border: "1px solid",
                          borderColor: `${stat.color}20`,
                          cursor: stat.value > 0 ? "pointer" : "default",
                          transition: "all 0.2s ease",
                          "&:hover":
                            stat.value > 0
                              ? {
                                  transform: "translateY(-2px)",
                                  boxShadow: `0 4px 12px ${stat.color}25`,
                                  borderColor: `${stat.color}40`,
                                  bgcolor: `${stat.color}12`,
                                }
                              : {},
                        }}
                      >
                        <Typography variant="caption" color="text.secondary">
                          {stat.label}
                        </Typography>
                        <Typography
                          variant="h6"
                          fontWeight={700}
                          sx={{ color: stat.color }}
                        >
                          {stat.value}
                        </Typography>
                      </Box>
                    </Grid>
                  ))}
                </Grid>
              </Box>
            ) : (
              <Box sx={{ textAlign: "center", py: 6 }}>
                <Typography variant="body2" color="text.secondary">
                  Nenhuma atividade encontrada
                </Typography>
              </Box>
            )}
          </IOSWidget>
        );

      case "taskDistribution": {
        // Generate insight text for data storytelling
        const getInsightText = () => {
          if (!taskStats || taskStats.total === 0) return "";

          const completedPercent = Math.round(
            (taskStats.done / taskStats.total) * 100,
          );

          // Priority: blocked tasks (alert), then completion rate
          if (taskStats.blocked > 0) {
            return `${taskStats.blocked} ${taskStats.blocked === 1 ? "tarefa bloqueada" : "tarefas bloqueadas"} requer atenção`;
          }
          if (completedPercent >= 75) {
            return `${completedPercent}% das tarefas concluídas`;
          }
          if (taskStats.in_progress > 0) {
            return `${taskStats.in_progress} ${taskStats.in_progress === 1 ? "tarefa" : "tarefas"} em andamento`;
          }
          return `${completedPercent}% das tarefas concluídas`;
        };

        const taskStatusData = [
          {
            name: "A Fazer",
            value: taskStats?.todo || 0,
            color: "#6b7280",
            gradId: "todo",
          },
          {
            name: "Em Progresso",
            value: taskStats?.in_progress || 0,
            color: "#f59e0b",
            gradId: "in_progress",
          },
          {
            name: "Em Revisão",
            value: taskStats?.review || 0,
            color: "#8b5cf6",
            gradId: "review",
          },
          {
            name: "Concluído",
            value: taskStats?.done || 0,
            color: "#10b981",
            gradId: "done",
          },
          {
            name: "Bloqueado",
            value: taskStats?.blocked || 0,
            color: "#ef4444",
            gradId: "blocked",
          },
        ].filter((item) => item.value > 0);

        const insightText = getInsightText();
        const insightColor =
          taskStats?.blocked && taskStats.blocked > 0 ? "#ef4444" : "#6b7280";

        return (
          <IOSWidget accentColor="#8b5cf6">
            <Box sx={{ mb: 1.5 }}>
              <Typography variant="h6" fontWeight={700}>
                Status das Tarefas
              </Typography>
              {taskStats && taskStats.total > 0 && (
                <Typography
                  variant="body2"
                  sx={{
                    color: insightColor,
                    fontWeight: 500,
                    mt: 0.5,
                  }}
                >
                  {insightText}
                </Typography>
              )}
            </Box>

            {loading ? (
              <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
                <CircularProgress />
              </Box>
            ) : taskStats && taskStats.total > 0 ? (
              <Box
                sx={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                }}
              >
                {/* Donut Chart - Centered and larger */}
                <Box sx={{ position: "relative", width: 200, height: 200 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <defs>
                        {Object.entries(DONUT_GRADIENTS).map(
                          ([id, { light, rich }]) => (
                            <linearGradient
                              key={id}
                              id={`donut-${id}`}
                              x1="0"
                              y1="0"
                              x2="0"
                              y2="1"
                            >
                              <stop
                                offset="0%"
                                stopColor={light}
                                stopOpacity={1}
                              />
                              <stop
                                offset="100%"
                                stopColor={rich}
                                stopOpacity={1}
                              />
                            </linearGradient>
                          ),
                        )}
                      </defs>
                      <Pie
                        data={taskStatusData}
                        cx="50%"
                        cy="50%"
                        innerRadius={55}
                        outerRadius={90}
                        paddingAngle={2}
                        dataKey="value"
                        stroke="none"
                      >
                        {taskStatusData.map((entry, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={`url(#donut-${entry.gradId})`}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value, name) => [`${value} tarefas`, name]}
                        contentStyle={{
                          backgroundColor: isDarkMode ? "#1e293b" : "#ffffff",
                          border: isDarkMode
                            ? "1px solid rgba(255,255,255,0.1)"
                            : "1px solid rgba(0,0,0,0.08)",
                          borderRadius: 12,
                          padding: "10px 14px",
                          boxShadow: isDarkMode
                            ? "0 4px 12px rgba(0,0,0,0.4)"
                            : "0 4px 12px rgba(0,0,0,0.1)",
                          color: isDarkMode ? "#f1f5f9" : "#1e293b",
                        }}
                        labelStyle={{
                          color: isDarkMode ? "#f1f5f9" : "#1e293b",
                        }}
                        itemStyle={{
                          color: isDarkMode ? "#f1f5f9" : "#1e293b",
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  {/* Center label */}
                  <Box
                    sx={{
                      position: "absolute",
                      top: "50%",
                      left: "50%",
                      transform: "translate(-50%, -50%)",
                      textAlign: "center",
                    }}
                  >
                    <Typography
                      variant="h4"
                      fontWeight={800}
                      sx={{ color: isDarkMode ? "#818cf8" : "#6366f1" }}
                    >
                      {taskStats.total}
                    </Typography>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      fontWeight={500}
                    >
                      Total
                    </Typography>
                  </Box>
                </Box>

                {/* Labels - Below the chart */}
                <Box
                  sx={{
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "center",
                    gap: 1.5,
                    mt: 2,
                    width: "100%",
                  }}
                >
                  {taskStatusData.map((item) => {
                    const percentage = Math.round(
                      (item.value / taskStats.total) * 100,
                    );
                    return (
                      <Box
                        key={item.name}
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          gap: 0.75,
                          px: 1.5,
                          py: 0.5,
                          borderRadius: 2,
                          bgcolor: `${DONUT_GRADIENTS[item.gradId].light}28`,
                        }}
                      >
                        <Box
                          sx={{
                            width: 9,
                            height: 9,
                            borderRadius: "50%",
                            background: `radial-gradient(circle at 35% 35%, ${DONUT_GRADIENTS[item.gradId].light}, ${DONUT_GRADIENTS[item.gradId].rich})`,
                            flexShrink: 0,
                            boxShadow: `0 1px 3px ${DONUT_GRADIENTS[item.gradId].rich}60`,
                          }}
                        />
                        <Typography
                          variant="caption"
                          sx={{
                            color: DONUT_GRADIENTS[item.gradId].rich,
                            fontWeight: 600,
                            fontSize: "0.75rem",
                          }}
                        >
                          {item.name} {percentage}%
                        </Typography>
                      </Box>
                    );
                  })}
                </Box>
              </Box>
            ) : (
              <Box sx={{ textAlign: "center", py: 6 }}>
                <Typography variant="body2" color="text.secondary">
                  Nenhuma tarefa
                </Typography>
              </Box>
            )}
          </IOSWidget>
        );
      }

      case "recentActivity":
        return (
          <IOSWidget accentColor="#6366f1">
            <Box
              sx={{ display: "flex", flexDirection: "column", height: "100%" }}
            >
              <Typography variant="h6" fontWeight={700} sx={{ mb: 2.5 }}>
                Atividade Recente
              </Typography>

              {loading ? (
                <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
                  <CircularProgress />
                </Box>
              ) : recentActivities.length > 0 ? (
                <>
                  <Box sx={{ flex: 1 }}>
                    {paginatedActivities.map((item, index) => {
                      const cfg = ACTIVITY_CONFIG[item.type];
                      const isLast = index === paginatedActivities.length - 1;
                      return (
                        <Box
                          key={item.id}
                          sx={{
                            display: "flex",
                            gap: 1.5,
                            position: "relative",
                          }}
                        >
                          {/* Timeline column */}
                          <Box
                            sx={{
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                              flexShrink: 0,
                              width: 32,
                            }}
                          >
                            <Box
                              sx={{
                                width: 32,
                                height: 32,
                                borderRadius: "50%",
                                bgcolor: cfg.bg,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                flexShrink: 0,
                                zIndex: 1,
                              }}
                            >
                              <cfg.Icon
                                sx={{ fontSize: 16, color: cfg.color }}
                              />
                            </Box>
                            {!isLast && (
                              <Box
                                sx={{
                                  width: "2px",
                                  flex: 1,
                                  minHeight: 12,
                                  bgcolor: "divider",
                                  my: 0.5,
                                }}
                              />
                            )}
                          </Box>

                          {/* Content */}
                          <Box
                            sx={{
                              flex: 1,
                              pb: isLast ? 0 : 2,
                              pt: 0.25,
                              minWidth: 0,
                            }}
                          >
                            <Box
                              sx={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "flex-start",
                                gap: 1,
                              }}
                            >
                              <Box
                                sx={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 0.75,
                                  minWidth: 0,
                                  flex: 1,
                                }}
                              >
                                <Typography
                                  variant="caption"
                                  fontWeight={700}
                                  sx={{
                                    color: cfg.color,
                                    textTransform: "uppercase",
                                    letterSpacing: "0.04em",
                                    lineHeight: 1,
                                    flexShrink: 0,
                                  }}
                                >
                                  {item.label}
                                </Typography>
                                {item.projectName && (
                                  <>
                                    <Typography
                                      variant="caption"
                                      sx={{
                                        color: "text.disabled",
                                        lineHeight: 1,
                                        flexShrink: 0,
                                      }}
                                    >
                                      ·
                                    </Typography>
                                    <Typography
                                      variant="caption"
                                      sx={{
                                        color: "text.disabled",
                                        lineHeight: 1,
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                        whiteSpace: "nowrap",
                                      }}
                                    >
                                      {item.projectName}
                                    </Typography>
                                  </>
                                )}
                              </Box>
                              <Typography
                                variant="caption"
                                color="text.disabled"
                                sx={{ flexShrink: 0, lineHeight: 1 }}
                              >
                                {item.time}
                              </Typography>
                            </Box>
                            <Typography
                              variant="body2"
                              fontWeight={500}
                              sx={{
                                mt: 0.4,
                                color: "text.primary",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {item.name}
                            </Typography>
                          </Box>
                        </Box>
                      );
                    })}
                  </Box>

                  {totalActivitiesPages > 1 && (
                    <Box
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 1,
                        mt: 2,
                        pt: 1.5,
                        borderTop: "1px solid",
                        borderColor: "divider",
                      }}
                    >
                      <IconButton
                        size="small"
                        onClick={() =>
                          setActivitiesPage((prev) => Math.max(prev - 1, 1))
                        }
                        disabled={activitiesPage === 1}
                      >
                        <KeyboardArrowLeft fontSize="small" />
                      </IconButton>
                      <Typography
                        variant="caption"
                        fontWeight={600}
                        color="text.secondary"
                      >
                        {activitiesPage} / {totalActivitiesPages}
                      </Typography>
                      <IconButton
                        size="small"
                        onClick={() =>
                          setActivitiesPage((prev) =>
                            Math.min(prev + 1, totalActivitiesPages),
                          )
                        }
                        disabled={activitiesPage === totalActivitiesPages}
                      >
                        <KeyboardArrowRight fontSize="small" />
                      </IconButton>
                    </Box>
                  )}
                </>
              ) : (
                <Box sx={{ textAlign: "center", py: 4 }}>
                  <Typography variant="body2" color="text.secondary">
                    Nenhuma atividade recente
                  </Typography>
                </Box>
              )}
            </Box>
          </IOSWidget>
        );

      default:
        return null;
    }
  };

  return (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      <Navbar />
      <Container maxWidth="xl" sx={{ mt: 3, mb: 4 }}>
        {/* Clean Header Section */}
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr auto", md: "1fr auto 1fr" },
            gridTemplateAreas: {
              xs: '"heading settings" "filters filters"',
              md: '"filters heading settings"',
            },
            alignItems: "center",
            mb: 4,
            gap: { xs: 1.5, md: 0 },
          }}
        >
          {/* Filter button — left on desktop, below heading on mobile */}
          <Box
            sx={{
              gridArea: "filters",
              display: "flex",
              gap: 1,
              alignItems: "center",
              justifyContent: { xs: "center", md: "flex-start" },
            }}
          >
            {(() => {
              const activeCount = countActiveFilters(dashboardFilters);
              const isDark = muiTheme.palette.mode === "dark";
              return (
                <Box
                  onClick={() => setFilterModalOpen(true)}
                  sx={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 0.75,
                    px: 1.5,
                    py: 0.75,
                    borderRadius: 99,
                    cursor: "pointer",
                    userSelect: "none",
                    bgcolor:
                      activeCount > 0
                        ? "rgba(99,102,241,0.1)"
                        : isDark
                          ? "rgba(255,255,255,0.06)"
                          : "rgba(0,0,0,0.04)",
                    border: "1px solid",
                    borderColor:
                      activeCount > 0 ? "rgba(99,102,241,0.4)" : "transparent",
                    transition: "all 0.18s ease",
                    "&:hover": {
                      bgcolor:
                        activeCount > 0
                          ? "rgba(99,102,241,0.15)"
                          : isDark
                            ? "rgba(255,255,255,0.10)"
                            : "rgba(0,0,0,0.07)",
                    },
                  }}
                >
                  <TuneRounded
                    sx={{
                      fontSize: 15,
                      color: activeCount > 0 ? "#6366f1" : "text.disabled",
                      flexShrink: 0,
                    }}
                  />
                  <Typography
                    variant="caption"
                    sx={{
                      fontWeight: activeCount > 0 ? 600 : 500,
                      color: activeCount > 0 ? "#6366f1" : "text.secondary",
                      letterSpacing: "0.01em",
                      lineHeight: 1,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {activeCount > 0 ? `Filtros (${activeCount})` : "Filtros"}
                  </Typography>
                  {activeCount > 0 && (
                    <Box
                      sx={{
                        minWidth: 18,
                        height: 18,
                        borderRadius: 99,
                        bgcolor: "#6366f1",
                        color: "white",
                        fontSize: "0.65rem",
                        fontWeight: 700,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        px: 0.5,
                        flexShrink: 0,
                      }}
                    >
                      {activeCount}
                    </Box>
                  )}
                </Box>
              );
            })()}
          </Box>

          {/* Heading — always centered */}
          <Box sx={{ gridArea: "heading", textAlign: "center" }}>
            <Typography
              variant="h4"
              fontWeight={700}
              sx={{
                color: "text.primary",
                letterSpacing: "-0.01em",
                mb: 0.5,
              }}
            >
              Olá, {firstName}
            </Typography>
            <Typography
              variant="body2"
              sx={{
                color: "text.secondary",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 0.5,
              }}
            >
              {loading ? (
                <CircularProgress size={12} sx={{ mr: 1 }} />
              ) : (
                summaryText
              )}
            </Typography>
          </Box>

          {/* Settings — right on all screens */}
          <Box
            sx={{
              gridArea: "settings",
              display: "flex",
              justifyContent: "flex-end",
              alignItems: "center",
            }}
          >
            <IconButton
              onClick={() => setCustomizeModalOpen(true)}
              sx={{
                bgcolor: "rgba(99, 102, 241, 0.08)",
                color: "#6366f1",
                "&:hover": {
                  bgcolor: "rgba(99, 102, 241, 0.15)",
                },
              }}
            >
              <Settings fontSize="small" />
            </IconButton>
          </Box>
        </Box>

        {/* All Widgets - Rendered in user's chosen order */}
        {visibleWidgets.length > 0 && (
          <Grid container spacing={2.5}>
            {visibleWidgets.map((widget) => {
              const gridSize = getWidgetGridSize(widget.type);
              return (
                <Grid item {...gridSize} key={widget.id}>
                  {renderWidget(widget.type)}
                </Grid>
              );
            })}
          </Grid>
        )}

        {/* Empty state */}
        {visibleWidgets.length === 0 && (
          <Box sx={{ textAlign: "center", py: 8 }}>
            <Typography variant="h6" color="text.secondary" gutterBottom>
              Nenhum widget visível
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Configure seu dashboard
            </Typography>
            <IconButton
              onClick={() => setCustomizeModalOpen(true)}
              sx={{ bgcolor: "rgba(99, 102, 241, 0.1)", color: "#6366f1" }}
            >
              <Settings />
            </IconButton>
          </Box>
        )}
      </Container>

      <WidgetCustomizationModal
        open={customizeModalOpen}
        onClose={() => setCustomizeModalOpen(false)}
      />

      <DashboardFilterModal
        open={filterModalOpen}
        onClose={() => setFilterModalOpen(false)}
        value={dashboardFilters}
        onApply={(f) => {
          setDashboardFilters(f);
          setActivitiesPage(1);
          setTeamWorkloadPage(1);
        }}
      />

      <TeamMemberDetailModal
        open={memberDetailOpen}
        onClose={() => {
          setMemberDetailOpen(false);
          setSelectedMember(null);
        }}
        memberId={selectedMember?.id || null}
        memberName={selectedMember?.full_name || ""}
        memberAvatar={selectedMember?.avatar_url}
      />

      <TasksByStatusModal
        open={statusModalOpen}
        onClose={() => {
          setStatusModalOpen(false);
          setSelectedStatus(null);
        }}
        status={selectedStatus?.key || null}
        statusLabel={selectedStatus?.label || ""}
        statusColor={selectedStatus?.color || "#6366f1"}
        projectIds={extraProjectIds ?? undefined}
        filterSprintIds={filterSprintIds}
        includeNullSprintTasks={includeNullSprintTasks}
      />
    </Box>
  );
}
