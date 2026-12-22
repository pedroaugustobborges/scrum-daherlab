import { useState, useEffect, useRef } from "react";
import {
  Box,
  Typography,
  Chip,
  CircularProgress,
  Tabs,
  Tab,
  Card,
  CardContent,
  Stack,
  Avatar,
  Grid,
  Button,
  Modal as MuiModal,
  IconButton,
  Fade,
  Backdrop,
  useTheme,
  ToggleButton,
  ToggleButtonGroup,
  alpha,
  Dialog,
  Tooltip,
} from "@mui/material";
import {
  CalendarToday,
  TrendingUp,
  Inventory,
  SpaceDashboard,
  Person,
  Flag,
  Functions,
  Add,
  Image as ImageIcon,
  ZoomIn,
  Close,
  OpenInFull,
  ZoomOut,
  Edit as EditIcon,
  CloudUpload,
  BarChart,
  CheckCircle,
} from "@mui/icons-material";
import Modal from "./Modal";
import SprintDetailsModal from "./SprintDetailsModal";
import CreateBacklogItemModal from "./CreateBacklogItemModal";
import CreateSprintModal from "./CreateSprintModal";
import { TasksByStatusModal } from "./dashboard";
import { supabase } from "@/lib/supabase";
import toast from "react-hot-toast";

interface ProjectDetailsModalProps {
  open: boolean;
  onClose: () => void;
  project: {
    id: string;
    name: string;
    description: string;
    status: string;
    start_date: string;
    end_date: string;
    mapping_process_url?: string;
  };
}

interface Sprint {
  id: string;
  name: string;
  status: string;
  start_date: string;
  end_date: string;
  velocity: number;
  team_id: string;
}

interface BacklogItem {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  story_points: number;
  assigned_to: string;
  assigned_to_profile?: { full_name: string };
}

interface TeamMember {
  id: string;
  full_name: string;
  avatar_url?: string;
  role: string;
}

const statusConfig: Record<string, { label: string; color: string }> = {
  todo: { label: "A Fazer", color: "#6b7280" },
  "in-progress": { label: "Em Progresso", color: "#f59e0b" },
  review: { label: "Em Revisão", color: "#8b5cf6" },
  done: { label: "Concluído", color: "#10b981" },
  blocked: { label: "Bloqueado", color: "#ef4444" },
};

const priorityConfig: Record<string, { label: string; color: string }> = {
  low: { label: "Baixa", color: "#6b7280" },
  medium: { label: "Média", color: "#f59e0b" },
  high: { label: "Alta", color: "#ef4444" },
  urgent: { label: "Urgente", color: "#dc2626" },
};

const sprintStatusConfig: Record<string, { label: string; color: string }> = {
  planning: { label: "Planejamento", color: "#6b7280" },
  active: { label: "Ativo", color: "#10b981" },
  completed: { label: "Concluído", color: "#6366f1" },
  cancelled: { label: "Cancelado", color: "#ef4444" },
};

const roleConfig: Record<string, { label: string; color: string }> = {
  product_owner: { label: "Product Owner", color: "#6366f1" },
  scrum_master: { label: "Scrum Master", color: "#8b5cf6" },
  developer: { label: "Developer", color: "#10b981" },
  member: { label: "Membro", color: "#6b7280" },
};

// Lightbox component for full-screen image viewing
function ImageLightbox({
  open,
  onClose,
  imageUrl,
  title,
}: {
  open: boolean;
  onClose: () => void;
  imageUrl: string;
  title: string;
}) {
  const [zoom, setZoom] = useState(1);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });

  const handleZoomIn = () => {
    setZoom((prev) => Math.min(prev + 0.5, 4));
  };

  const handleZoomOut = () => {
    setZoom((prev) => {
      const newZoom = Math.max(prev - 0.5, 1);
      if (newZoom === 1) setPosition({ x: 0, y: 0 });
      return newZoom;
    });
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (zoom > 1) {
      setIsDragging(true);
      setDragStart({ x: e.clientX - position.x, y: e.clientY - position.y });
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDragging && zoom > 1) {
      setPosition({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y,
      });
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  const handleReset = () => {
    setZoom(1);
    setPosition({ x: 0, y: 0 });
  };

  return (
    <MuiModal
      open={open}
      onClose={onClose}
      closeAfterTransition
      slots={{ backdrop: Backdrop }}
      slotProps={{
        backdrop: {
          timeout: 300,
          sx: { bgcolor: "rgba(0, 0, 0, 0.95)" },
        },
      }}
    >
      <Fade in={open}>
        <Box
          sx={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            display: "flex",
            flexDirection: "column",
            outline: "none",
          }}
        >
          {/* Header */}
          <Box
            sx={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              p: 2,
              bgcolor: "rgba(0, 0, 0, 0.5)",
            }}
          >
            <Typography variant="h6" color="white" fontWeight={600}>
              {title}
            </Typography>
            <Box sx={{ display: "flex", gap: 1 }}>
              <IconButton
                onClick={handleZoomOut}
                disabled={zoom <= 1}
                sx={{
                  color: "white",
                  bgcolor: "rgba(255, 255, 255, 0.1)",
                  "&:hover": { bgcolor: "rgba(255, 255, 255, 0.2)" },
                  "&.Mui-disabled": { color: "rgba(255, 255, 255, 0.3)" },
                }}
              >
                <ZoomOut />
              </IconButton>
              <Chip
                label={`${Math.round(zoom * 100)}%`}
                sx={{
                  bgcolor: "rgba(99, 102, 241, 0.8)",
                  color: "white",
                  fontWeight: 600,
                }}
              />
              <IconButton
                onClick={handleZoomIn}
                disabled={zoom >= 4}
                sx={{
                  color: "white",
                  bgcolor: "rgba(255, 255, 255, 0.1)",
                  "&:hover": { bgcolor: "rgba(255, 255, 255, 0.2)" },
                  "&.Mui-disabled": { color: "rgba(255, 255, 255, 0.3)" },
                }}
              >
                <ZoomIn />
              </IconButton>
              <IconButton
                onClick={handleReset}
                sx={{
                  color: "white",
                  bgcolor: "rgba(255, 255, 255, 0.1)",
                  "&:hover": { bgcolor: "rgba(255, 255, 255, 0.2)" },
                }}
              >
                <OpenInFull />
              </IconButton>
              <IconButton
                onClick={onClose}
                sx={{
                  color: "white",
                  bgcolor: "rgba(239, 68, 68, 0.8)",
                  "&:hover": { bgcolor: "rgba(239, 68, 68, 1)" },
                }}
              >
                <Close />
              </IconButton>
            </Box>
          </Box>

          {/* Image Container */}
          <Box
            sx={{
              flex: 1,
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              overflow: "hidden",
              cursor: zoom > 1 ? (isDragging ? "grabbing" : "grab") : "default",
            }}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
          >
            <Box
              component="img"
              src={imageUrl}
              alt="Mapa de Processos"
              sx={{
                maxWidth: zoom === 1 ? "90%" : "none",
                maxHeight: zoom === 1 ? "90%" : "none",
                objectFit: "contain",
                transform: `scale(${zoom}) translate(${position.x / zoom}px, ${position.y / zoom}px)`,
                transition: isDragging ? "none" : "transform 0.2s ease-out",
                userSelect: "none",
                pointerEvents: "none",
              }}
              draggable={false}
            />
          </Box>

          {/* Footer hint */}
          <Box
            sx={{
              p: 2,
              textAlign: "center",
              bgcolor: "rgba(0, 0, 0, 0.5)",
            }}
          >
            <Typography variant="caption" color="rgba(255, 255, 255, 0.7)">
              Use os botoes de zoom para ampliar. {zoom > 1 && "Arraste para mover a imagem."}
            </Typography>
          </Box>
        </Box>
      </Fade>
    </MuiModal>
  );
}

export default function ProjectDetailsModal({
  open,
  onClose,
  project,
}: ProjectDetailsModalProps) {
  const theme = useTheme();
  const isDarkMode = theme.palette.mode === "dark";
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState(0);
  const [sprintDetailsOpen, setSprintDetailsOpen] = useState(false);
  const [selectedSprint, setSelectedSprint] = useState<Sprint | null>(null);
  const [backlogItemModalOpen, setBacklogItemModalOpen] = useState(false);
  const [selectedBacklogItem, setSelectedBacklogItem] =
    useState<BacklogItem | null>(null);
  const [createSprintModalOpen, setCreateSprintModalOpen] = useState(false);
  const [createBacklogModalOpen, setCreateBacklogModalOpen] = useState(false);
  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [backlogItems, setBacklogItems] = useState<BacklogItem[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [processMapUrl, setProcessMapUrl] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [memberTaskCounts, setMemberTaskCounts] = useState<Record<string, number>>({});
  const [medalModal, setMedalModal] = useState<TeamMember | null>(null);

  const [statistics, setStatistics] = useState({
    totalBacklogItems: 0,
    totalSprints: 0,
    activeSprints: 0,
    completedSprints: 0,
    totalStoryPoints: 0,
    completedStoryPoints: 0,
    todo: 0,
    in_progress: 0,
    review: 0,
    done: 0,
    blocked: 0,
  });
  const [selectedStatus, setSelectedStatus] = useState<{
    key: string;
    label: string;
    color: string;
  } | null>(null);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [progressMode, setProgressMode] = useState<'tasks' | 'points'>('tasks');

  useEffect(() => {
    if (open) {
      fetchProjectDetails();
    }
  }, [open, project.id]);

  const fetchProjectDetails = async () => {
    setLoading(true);
    try {
      // Fetch project with mapping_process_url
      const { data: projectData, error: projectError } = await supabase
        .from("projects")
        .select("mapping_process_url")
        .eq("id", project.id)
        .single();

      if (!projectError && projectData) {
        setProcessMapUrl(projectData.mapping_process_url || null);
      }

      // Fetch all data in parallel
      const [sprintsRes, backlogRes, statsRes] = await Promise.all([
        // Fetch sprints
        supabase
          .from("sprints")
          .select("id, name, status, start_date, end_date, velocity, team_id")
          .eq("project_id", project.id)
          .order("start_date", { ascending: false }),

        // Fetch backlog items (tasks not in a sprint)
        supabase
          .from("tasks")
          .select(
            "id, title, description, status, priority, story_points, assigned_to, assigned_to_profile:profiles!assigned_to(full_name)"
          )
          .eq("project_id", project.id)
          .is("sprint_id", null)
          .order("created_at", { ascending: false }),

        // Fetch all tasks for statistics
        supabase
          .from("tasks")
          .select("id, status, story_points, assigned_to")
          .eq("project_id", project.id),
      ]);

      if (sprintsRes.error) throw sprintsRes.error;
      if (backlogRes.error) throw backlogRes.error;
      if (statsRes.error) throw statsRes.error;

      setSprints(sprintsRes.data || []);

      // Transform backlog items to handle assigned_to_profile array
      const transformedBacklog = (backlogRes.data || []).map((item: any) => ({
        ...item,
        assigned_to_profile: Array.isArray(item.assigned_to_profile)
          ? item.assigned_to_profile[0]
          : item.assigned_to_profile,
      }));
      setBacklogItems(transformedBacklog);

      // Get current team IDs from the canonical project_teams table
      const { data: projectTeamsData } = await supabase
        .from("project_teams")
        .select("team_id")
        .eq("project_id", project.id);

      const uniqueTeamIds = [
        ...new Set(
          (projectTeamsData || []).map((pt) => pt.team_id).filter(Boolean)
        ),
      ];

      if (uniqueTeamIds.length > 0) {
        const { data: teamsData } = await supabase
          .from("team_members")
          .select(
            "role, user_profile:profiles!user_id(id, full_name, avatar_url)"
          )
          .in("team_id", uniqueTeamIds);

        // Deduplicate by user id — a member in multiple teams appears only once
        const uniqueMembers = teamsData
          ?.map((tm: any) => ({
            ...tm.user_profile,
            role: tm.role,
          }))
          .filter((m: any) => m?.id)
          .reduce((acc: TeamMember[], curr: TeamMember) => {
            if (!acc.find((m) => m.id === curr.id)) {
              acc.push(curr);
            }
            return acc;
          }, []);

        setTeamMembers(uniqueMembers || []);
      } else {
        setTeamMembers([]);
      }

      // Calculate statistics
      const allTasks = statsRes.data || [];
      const activeSprints = (sprintsRes.data || []).filter(
        (s) => s.status === "active"
      ).length;
      const completedSprints = (sprintsRes.data || []).filter(
        (s) => s.status === "completed"
      ).length;
      const totalStoryPoints = allTasks.reduce(
        (sum, task) => sum + (task.story_points || 0),
        0
      );
      const completedStoryPoints = allTasks
        .filter((task) => task.status === "done")
        .reduce((sum, task) => sum + (task.story_points || 0), 0);

      setStatistics({
        totalBacklogItems: (backlogRes.data || []).length,
        totalSprints: (sprintsRes.data || []).length,
        activeSprints,
        completedSprints,
        totalStoryPoints,
        completedStoryPoints,
        todo: allTasks.filter((t) => t.status === "todo").length,
        in_progress: allTasks.filter((t) => t.status === "in-progress").length,
        review: allTasks.filter((t) => t.status === "review").length,
        done: allTasks.filter((t) => t.status === "done").length,
        blocked: allTasks.filter((t) => t.status === "blocked").length,
      });

      // Compute done-task counts per member for medal logic
      const counts: Record<string, number> = {};
      (allTasks as any[])
        .filter((t) => t.status === "done" && t.assigned_to)
        .forEach((t) => {
          counts[t.assigned_to] = (counts[t.assigned_to] || 0) + 1;
        });
      setMemberTaskCounts(counts);
    } catch (error) {
      console.error("Error fetching project details:", error);
      toast.error("Erro ao carregar detalhes do projeto");
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (date: string) => {
    if (!date) return "-";
    return new Date(date).toLocaleDateString("pt-BR");
  };

  const handleOpenSprintDetails = (sprint: Sprint) => {
    setSelectedSprint(sprint);
    setSprintDetailsOpen(true);
  };

  const handleCloseSprintDetails = () => {
    setSprintDetailsOpen(false);
    setSelectedSprint(null);
  };

  const handleOpenBacklogItem = (item: BacklogItem) => {
    setSelectedBacklogItem(item);
    setBacklogItemModalOpen(true);
  };

  const handleCloseBacklogItem = () => {
    setBacklogItemModalOpen(false);
    setSelectedBacklogItem(null);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate file type
    const validTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"];
    if (!validTypes.includes(file.type)) {
      toast.error("Formato inválido. Use JPG, PNG, GIF ou WebP.");
      return;
    }

    // Validate file size (2MB max)
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Arquivo muito grande. Máximo 2MB.");
      return;
    }

    setUploadingImage(true);

    try {
      const fileExt = file.name.split(".").pop();
      const fileName = `${project.id}/process-map-${Date.now()}.${fileExt}`;

      const { data, error } = await supabase.storage
        .from("project-images")
        .upload(fileName, file, {
          cacheControl: "3600",
          upsert: true,
        });

      if (error) throw error;

      // Get public URL
      const { data: publicUrlData } = supabase.storage
        .from("project-images")
        .getPublicUrl(data.path);

      const newUrl = publicUrlData.publicUrl;

      // Update project with new image URL
      const { error: updateError } = await supabase
        .from("projects")
        .update({ mapping_process_url: newUrl })
        .eq("id", project.id);

      if (updateError) throw updateError;

      setProcessMapUrl(newUrl);
      toast.success(processMapUrl ? "Imagem atualizada com sucesso!" : "Imagem adicionada com sucesso!");
    } catch (error) {
      console.error("Error uploading image:", error);
      toast.error("Erro ao fazer upload da imagem");
    } finally {
      setUploadingImage(false);
      // Reset file input
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  const handleStatusClick = (key: string, label: string, color: string) => {
    setSelectedStatus({ key, label, color });
    setStatusModalOpen(true);
  };

  const totalTasks = statistics.todo + statistics.in_progress + statistics.review + statistics.done + statistics.blocked;
  const tasksProgress = totalTasks > 0 ? Math.round((statistics.done / totalTasks) * 100) : 0;
  const pointsProgress = statistics.totalStoryPoints > 0 ? Math.round((statistics.completedStoryPoints / statistics.totalStoryPoints) * 100) : 0;
  const activeProgress = progressMode === 'tasks' ? tasksProgress : pointsProgress;
  const progressBarGradient = progressMode === 'tasks'
    ? 'linear-gradient(90deg, #818cf8 0%, #6366f1 100%)'
    : 'linear-gradient(90deg, #fde68a 0%, #f59e0b 100%)';
  const progressLabelColor = progressMode === 'tasks' ? '#6366f1' : '#d97706';
  const showInsight = totalTasks > 0 && statistics.totalStoryPoints > 0 && Math.abs(pointsProgress - tasksProgress) >= 10;
  const insightDelta = pointsProgress - tasksProgress;

  const getMedal = (count: number) => {
    if (count >= 30) return { emoji: "🥇", label: "Ouro", color: "#f59e0b", tier: "gold" as const };
    if (count >= 20) return { emoji: "🥈", label: "Prata", color: "#94a3b8", tier: "silver" as const };
    if (count >= 10) return { emoji: "🥉", label: "Bronze", color: "#cd7f32", tier: "bronze" as const };
    return null;
  };

  const getFirstName = (fullName: string) => fullName.split(" ")[0];

  const TASK_STATUS_TILES = [
    { key: "todo",        label: "A Fazer",      value: statistics.todo,        color: "#6b7280" },
    { key: "in-progress", label: "Em Progresso", value: statistics.in_progress, color: "#f59e0b" },
    { key: "review",      label: "Em Revisão",   value: statistics.review,      color: "#8b5cf6" },
    { key: "done",        label: "Concluído",    value: statistics.done,        color: "#10b981" },
    { key: "blocked",     label: "Bloqueado",    value: statistics.blocked,     color: "#ef4444" },
  ];

  if (loading) {
    return (
      <Modal open={open} onClose={onClose} title={project.name} maxWidth="lg">
        <Box
          sx={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            py: 8,
          }}
        >
          <CircularProgress size={60} />
        </Box>
      </Modal>
    );
  }

  return (
    <Modal open={open} onClose={onClose} title={project.name} maxWidth="lg">
      <Box>
        {/* Project Overview Header */}
        <Card
          elevation={0}
          sx={{
            mb: 3,
            background:
              "linear-gradient(135deg, rgba(99, 102, 241, 0.05) 0%, rgba(139, 92, 246, 0.05) 100%)",
            border: "2px solid rgba(99, 102, 241, 0.1)",
            borderRadius: 3,
          }}
        >
          <CardContent sx={{ p: 3 }}>
            <Grid container spacing={3}>
              <Grid item xs={12} md={8}>
                <Typography
                  variant="body1"
                  color="text.secondary"
                  sx={{ mb: 2 }}
                >
                  {project.description || "Sem descricao"}
                </Typography>

                <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", mb: 2 }}>
                  <Box>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      fontWeight={600}
                    >
                      Inicio
                    </Typography>
                    <Box
                      sx={{ display: "flex", alignItems: "center", gap: 0.5 }}
                    >
                      <CalendarToday sx={{ fontSize: 14, color: "#6366f1" }} />
                      <Typography variant="body2" fontWeight={600}>
                        {formatDate(project.start_date)}
                      </Typography>
                    </Box>
                  </Box>

                  <Box>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      fontWeight={600}
                    >
                      Termino
                    </Typography>
                    <Box
                      sx={{ display: "flex", alignItems: "center", gap: 0.5 }}
                    >
                      <CalendarToday sx={{ fontSize: 14, color: "#6366f1" }} />
                      <Typography variant="body2" fontWeight={600}>
                        {formatDate(project.end_date)}
                      </Typography>
                    </Box>
                  </Box>
                </Box>

                {teamMembers.length > 0 && (
                  <Box>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      fontWeight={600}
                      sx={{ mb: 1.5, display: "block" }}
                    >
                      Membros do Projeto ({teamMembers.length})
                    </Typography>
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5 }}>
                      {teamMembers.map((member) => {
                        const memberRole =
                          roleConfig[member.role] || roleConfig.member;
                        return (
                          <Card
                            key={member.id}
                            elevation={0}
                            sx={{
                              border: `2px solid ${memberRole.color}20`,
                              borderRadius: 2,
                              transition: "all 0.2s",
                              cursor: "pointer",
                              bgcolor: `${memberRole.color}08`,
                              "&:hover": {
                                border: `2px solid ${memberRole.color}`,
                                boxShadow: `0 4px 12px ${memberRole.color}30`,
                                transform: "translateY(-2px)",
                              },
                            }}
                          >
                            <CardContent
                              sx={{ p: 1.5, "&:last-child": { pb: 1.5 } }}
                            >
                              <Box
                                sx={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 1.5,
                                }}
                              >
                                {(() => {
                                  const count = memberTaskCounts[member.id] ?? 0;
                                  const medal = getMedal(count);
                                  return (
                                    <Box sx={{ position: "relative", flexShrink: 0 }}>
                                      <Avatar
                                        src={member.avatar_url ?? undefined}
                                        alt={member.full_name}
                                        sx={{
                                          width: 36,
                                          height: 36,
                                          bgcolor: memberRole.color,
                                          fontSize: "0.9rem",
                                          fontWeight: 700,
                                        }}
                                      >
                                        {member.full_name?.charAt(0) || "U"}
                                      </Avatar>
                                      {medal && (
                                        <Tooltip
                                          title={`Medalha de ${medal.label} — ${count} tarefas concluídas`}
                                          placement="top"
                                        >
                                          <Box
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setMedalModal(member);
                                            }}
                                            sx={{
                                              position: "absolute",
                                              top: -6,
                                              right: -6,
                                              fontSize: "0.85rem",
                                              lineHeight: 1,
                                              cursor: "pointer",
                                              filter: "drop-shadow(0 1px 3px rgba(0,0,0,0.3))",
                                              transition: "transform 0.2s ease",
                                              "&:hover": { transform: "scale(1.4)" },
                                              userSelect: "none",
                                            }}
                                          >
                                            {medal.emoji}
                                          </Box>
                                        </Tooltip>
                                      )}
                                    </Box>
                                  );
                                })()}
                                <Box sx={{ minWidth: 0 }}>
                                  <Typography
                                    variant="body2"
                                    fontWeight={700}
                                    sx={{
                                      color: "text.primary",
                                      lineHeight: 1.2,
                                      mb: 0.3,
                                    }}
                                  >
                                    {member.full_name}
                                  </Typography>
                                  <Chip
                                    label={memberRole.label}
                                    size="small"
                                    sx={{
                                      height: 18,
                                      fontSize: "0.65rem",
                                      fontWeight: 700,
                                      bgcolor: `${memberRole.color}`,
                                      color: "white",
                                      "& .MuiChip-label": {
                                        px: 1,
                                      },
                                    }}
                                  />
                                </Box>
                              </Box>
                            </CardContent>
                          </Card>
                        );
                      })}
                    </Box>
                  </Box>
                )}
              </Grid>

              <Grid item xs={12} md={4}>
                <Stack spacing={2}>
                  <Box
                    sx={{
                      p: 2,
                      borderRadius: 2,
                      bgcolor: isDarkMode ? "#1e293b" : "white",
                      border: "1px solid rgba(99, 102, 241, 0.2)",
                    }}
                  >
                    {/* Header row */}
                    <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1 }}>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.75 }}>
                        {progressMode === 'tasks'
                          ? <CheckCircle sx={{ fontSize: 18, color: "#6366f1" }} />
                          : <Functions sx={{ fontSize: 18, color: "#d97706" }} />
                        }
                        <Typography variant="body2" fontWeight={600}>
                          Progresso Geral
                        </Typography>
                      </Box>
                      <Chip
                        label={`${activeProgress}%`}
                        size="small"
                        sx={{
                          fontWeight: 700,
                          fontSize: '0.75rem',
                          bgcolor: alpha(progressLabelColor, 0.12),
                          color: progressLabelColor,
                          height: 22,
                        }}
                      />
                    </Box>

                    {/* iOS toggle */}
                    <Box sx={{ bgcolor: 'rgba(99,102,241,0.07)', borderRadius: '10px', p: '3px', mb: 1.5 }}>
                      <ToggleButtonGroup
                        value={progressMode}
                        exclusive
                        onChange={(_, v) => v && setProgressMode(v)}
                        fullWidth
                        size="small"
                      >
                        <ToggleButton
                          value="tasks"
                          sx={{
                            border: '0 !important',
                            borderRadius: '8px !important',
                            py: 0.4,
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            color: progressMode === 'tasks' ? '#6366f1' : 'text.secondary',
                            bgcolor: progressMode === 'tasks' ? 'white !important' : 'transparent',
                            boxShadow: progressMode === 'tasks' ? '0 1px 4px rgba(0,0,0,0.12)' : 'none',
                            gap: 0.5,
                          }}
                        >
                          <CheckCircle sx={{ fontSize: 13 }} /> Tarefas
                        </ToggleButton>
                        <ToggleButton
                          value="points"
                          sx={{
                            border: '0 !important',
                            borderRadius: '8px !important',
                            py: 0.4,
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            color: progressMode === 'points' ? '#d97706' : 'text.secondary',
                            bgcolor: progressMode === 'points' ? 'white !important' : 'transparent',
                            boxShadow: progressMode === 'points' ? '0 1px 4px rgba(0,0,0,0.12)' : 'none',
                            gap: 0.5,
                          }}
                        >
                          <Functions sx={{ fontSize: 13 }} /> Pontos
                        </ToggleButton>
                      </ToggleButtonGroup>
                    </Box>

                    {/* Glossy bar */}
                    <Box sx={{ position: 'relative', height: 8, borderRadius: 4, bgcolor: 'rgba(0,0,0,0.07)', overflow: 'hidden', mb: 0.75 }}>
                      <Box sx={{
                        position: 'absolute', inset: 0, right: 'auto', width: `${activeProgress}%`, borderRadius: 4,
                        background: progressBarGradient,
                        transition: 'width 0.6s cubic-bezier(0.4, 0, 0.2, 1)',
                        '&::after': {
                          content: '""', position: 'absolute', inset: 0, borderRadius: 'inherit',
                          background: 'linear-gradient(to bottom, rgba(255,255,255,0.30) 0%, transparent 55%)',
                          pointerEvents: 'none',
                        },
                      }} />
                    </Box>

                    {/* Insight chip */}
                    {showInsight && (
                      <Chip
                        label={insightDelta > 0
                          ? `Tarefas leves primeiro — pontos ${insightDelta > 0 ? '+' : ''}${insightDelta}% à frente`
                          : `Tarefas pesadas primeiro — pts ${insightDelta}% vs tarefas`}
                        size="small"
                        sx={{
                          mb: 0.75,
                          height: 20,
                          fontSize: '0.6rem',
                          fontWeight: 600,
                          bgcolor: insightDelta > 0 ? 'rgba(16,185,129,0.1)' : 'rgba(245,158,11,0.1)',
                          color: insightDelta > 0 ? '#10b981' : '#d97706',
                          '& .MuiChip-label': { px: 1 },
                        }}
                      />
                    )}

                    <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                      {progressMode === 'tasks'
                        ? `${statistics.done} / ${totalTasks} tarefas concluídas`
                        : `${statistics.completedStoryPoints} / ${statistics.totalStoryPoints} pontos`}
                    </Typography>
                  </Box>

                  <Box sx={{ display: "flex", gap: 1 }}>
                    <Box
                      sx={{
                        flex: 1,
                        p: 1.5,
                        borderRadius: 2,
                        bgcolor: "rgba(16, 185, 129, 0.1)",
                        textAlign: "center",
                      }}
                    >
                      <Typography
                        variant="h6"
                        fontWeight={700}
                        sx={{ color: "#10b981" }}
                      >
                        {statistics.activeSprints}
                      </Typography>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        fontWeight={600}
                      >
                        Sprints Ativos
                      </Typography>
                    </Box>

                    <Box
                      sx={{
                        flex: 1,
                        p: 1.5,
                        borderRadius: 2,
                        bgcolor: "rgba(245, 158, 11, 0.1)",
                        textAlign: "center",
                      }}
                    >
                      <Typography
                        variant="h6"
                        fontWeight={700}
                        sx={{ color: "#f59e0b" }}
                      >
                        {statistics.totalBacklogItems}
                      </Typography>
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        fontWeight={600}
                      >
                        No Backlog
                      </Typography>
                    </Box>
                  </Box>
                </Stack>
              </Grid>
            </Grid>
          </CardContent>
        </Card>

        {/* Tabs */}
        <Box sx={{ borderBottom: 1, borderColor: "divider", mb: 3 }}>
          <Tabs
            value={activeTab}
            onChange={(_, newValue) => setActiveTab(newValue)}
          >
            <Tab label="Visão Geral" icon={<BarChart />} iconPosition="start" />
            <Tab label="Sprints" icon={<SpaceDashboard />} iconPosition="start" />
            <Tab label="Backlog" icon={<Inventory />} iconPosition="start" />
          </Tabs>
        </Box>

        {/* Visão Geral Tab */}
        {activeTab === 0 && (
          <Box>
            {/* Dual-mode progress section */}
            <Box sx={{ mb: 3, p: 2.5, borderRadius: 3, bgcolor: isDarkMode ? 'rgba(30,41,59,0.6)' : 'rgba(99,102,241,0.03)', border: '1px solid rgba(99,102,241,0.1)' }}>
              {/* Label row */}
              <Box sx={{ display: "flex", alignItems: "center", justifyContent: "space-between", mb: 1.5 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  {progressMode === 'tasks'
                    ? <CheckCircle sx={{ fontSize: 18, color: '#6366f1' }} />
                    : <Functions sx={{ fontSize: 18, color: '#d97706' }} />
                  }
                  <Typography variant="body2" fontWeight={700} sx={{ color: progressLabelColor }}>
                    {activeProgress}%
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {progressMode === 'tasks'
                      ? `${statistics.done} / ${totalTasks} tarefas`
                      : `${statistics.completedStoryPoints} / ${statistics.totalStoryPoints} pts`}
                  </Typography>
                </Box>

                {/* iOS toggle */}
                <Box sx={{ bgcolor: 'rgba(99,102,241,0.07)', borderRadius: '10px', p: '3px' }}>
                  <ToggleButtonGroup
                    value={progressMode}
                    exclusive
                    onChange={(_, v) => v && setProgressMode(v)}
                    size="small"
                  >
                    <ToggleButton
                      value="tasks"
                      sx={{
                        border: '0 !important',
                        borderRadius: '8px !important',
                        px: 1.5,
                        py: 0.4,
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        color: progressMode === 'tasks' ? '#6366f1' : 'text.secondary',
                        bgcolor: progressMode === 'tasks' ? 'white !important' : 'transparent',
                        boxShadow: progressMode === 'tasks' ? '0 1px 4px rgba(0,0,0,0.12)' : 'none',
                        gap: 0.5,
                      }}
                    >
                      <CheckCircle sx={{ fontSize: 14 }} /> Tarefas
                    </ToggleButton>
                    <ToggleButton
                      value="points"
                      sx={{
                        border: '0 !important',
                        borderRadius: '8px !important',
                        px: 1.5,
                        py: 0.4,
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        color: progressMode === 'points' ? '#d97706' : 'text.secondary',
                        bgcolor: progressMode === 'points' ? 'white !important' : 'transparent',
                        boxShadow: progressMode === 'points' ? '0 1px 4px rgba(0,0,0,0.12)' : 'none',
                        gap: 0.5,
                      }}
                    >
                      <Functions sx={{ fontSize: 14 }} /> Pontos
                    </ToggleButton>
                  </ToggleButtonGroup>
                </Box>
              </Box>

              {/* Glossy bar */}
              <Box sx={{ position: 'relative', height: 10, borderRadius: 5, bgcolor: 'rgba(0,0,0,0.07)', overflow: 'hidden' }}>
                <Box sx={{
                  position: 'absolute', inset: 0, right: 'auto', width: `${activeProgress}%`, borderRadius: 5,
                  background: progressBarGradient,
                  transition: 'width 0.6s cubic-bezier(0.4, 0, 0.2, 1)',
                  '&::after': {
                    content: '""', position: 'absolute', inset: 0, borderRadius: 'inherit',
                    background: 'linear-gradient(to bottom, rgba(255,255,255,0.30) 0%, transparent 55%)',
                    pointerEvents: 'none',
                  },
                }} />
              </Box>

              {/* Insight chip */}
              {showInsight && (
                <Chip
                  label={insightDelta > 0
                    ? `Tarefas leves primeiro — pontos ${insightDelta > 0 ? '+' : ''}${insightDelta}% à frente das tarefas`
                    : `Tarefas pesadas primeiro — pontos ${insightDelta}% atrás das tarefas`}
                  size="small"
                  sx={{
                    mt: 1.5,
                    height: 22,
                    fontSize: '0.65rem',
                    fontWeight: 600,
                    bgcolor: insightDelta > 0 ? 'rgba(16,185,129,0.1)' : 'rgba(245,158,11,0.1)',
                    color: insightDelta > 0 ? '#10b981' : '#d97706',
                    '& .MuiChip-label': { px: 1.5 },
                  }}
                />
              )}
            </Box>

            {/* Status tiles grid */}
            <Grid container spacing={2}>
              {TASK_STATUS_TILES.map((tile) => (
                <Grid item xs={6} sm={4} key={tile.key}>
                  <Box
                    onClick={() => tile.value > 0 && handleStatusClick(tile.key, tile.label, tile.color)}
                    sx={{
                      p: 2.5,
                      borderRadius: 3,
                      bgcolor: `${tile.color}08`,
                      border: "2px solid",
                      borderColor: `${tile.color}20`,
                      cursor: tile.value > 0 ? "pointer" : "default",
                      transition: "all 0.25s cubic-bezier(0.4, 0, 0.2, 1)",
                      "&:hover": tile.value > 0 ? {
                        transform: "translateY(-4px)",
                        boxShadow: `0 8px 24px ${tile.color}25`,
                        borderColor: `${tile.color}50`,
                        bgcolor: `${tile.color}12`,
                      } : {},
                    }}
                  >
                    <Typography variant="caption" color="text.secondary" fontWeight={600} sx={{ display: "block", mb: 0.5 }}>
                      {tile.label}
                    </Typography>
                    <Typography variant="h4" fontWeight={800} sx={{ color: tile.color, lineHeight: 1 }}>
                      {tile.value}
                    </Typography>
                    {tile.value > 0 && (
                      <Typography variant="caption" sx={{ color: tile.color, opacity: 0.7, fontWeight: 500 }}>
                        Ver tarefas →
                      </Typography>
                    )}
                  </Box>
                </Grid>
              ))}
            </Grid>
          </Box>
        )}

        {/* Tab Panels */}
        {activeTab === 1 && (
          <Box>
            {/* Sprints Header with Create Button */}
            <Box
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                mb: 3,
              }}
            >
              <Box>
                <Typography variant="h6" fontWeight={700}>
                  Sprints do Projeto
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {sprints.length} sprint{sprints.length !== 1 ? "s" : ""} encontrado{sprints.length !== 1 ? "s" : ""}
                </Typography>
              </Box>
              <Button
                variant="contained"
                startIcon={<Add />}
                onClick={() => setCreateSprintModalOpen(true)}
                sx={{
                  px: 3,
                  py: 1,
                  borderRadius: 2,
                  fontWeight: 600,
                  background: "linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)",
                  boxShadow: "0 4px 12px rgba(99, 102, 241, 0.3)",
                  "&:hover": {
                    background: "linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)",
                    boxShadow: "0 6px 16px rgba(99, 102, 241, 0.4)",
                  },
                }}
              >
                Novo Sprint
              </Button>
            </Box>

            {sprints.length === 0 ? (
              <Box
                sx={{
                  textAlign: "center",
                  py: 6,
                  px: 3,
                  borderRadius: 3,
                  bgcolor: "rgba(99, 102, 241, 0.05)",
                  border: "2px dashed rgba(99, 102, 241, 0.2)",
                }}
              >
                <SpaceDashboard
                  sx={{ fontSize: 60, color: "#6366f1", opacity: 0.3, mb: 2 }}
                />
                <Typography variant="h6" fontWeight={700} gutterBottom>
                  Nenhum sprint criado ainda
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                  Crie o primeiro sprint para este projeto
                </Typography>
                <Button
                  variant="outlined"
                  startIcon={<Add />}
                  onClick={() => setCreateSprintModalOpen(true)}
                  sx={{
                    px: 4,
                    py: 1.5,
                    borderRadius: 2,
                    borderWidth: 2,
                    borderColor: "#6366f1",
                    color: "#6366f1",
                    fontWeight: 600,
                    "&:hover": {
                      borderWidth: 2,
                      borderColor: "#6366f1",
                      bgcolor: "rgba(99, 102, 241, 0.05)",
                    },
                  }}
                >
                  Criar Primeiro Sprint
                </Button>
              </Box>
            ) : (
              <Stack spacing={2}>
                {sprints.map((sprint) => (
                  <Card
                    key={sprint.id}
                    elevation={0}
                    onClick={() => handleOpenSprintDetails(sprint)}
                    sx={{
                      border: "2px solid rgba(99, 102, 241, 0.1)",
                      borderRadius: 3,
                      transition: "all 0.2s",
                      cursor: "pointer",
                      "&:hover": {
                        border: "2px solid rgba(99, 102, 241, 0.3)",
                        boxShadow: "0 4px 12px rgba(99, 102, 241, 0.15)",
                      },
                    }}
                  >
                    <CardContent sx={{ p: 2.5 }}>
                      <Box
                        sx={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <Box sx={{ flex: 1 }}>
                          <Typography
                            variant="h6"
                            fontWeight={700}
                            gutterBottom
                          >
                            {sprint.name}
                          </Typography>

                          <Box
                            sx={{ display: "flex", gap: 2, flexWrap: "wrap" }}
                          >
                            <Chip
                              label={
                                sprintStatusConfig[sprint.status]?.label ||
                                sprint.status
                              }
                              size="small"
                              sx={{
                                bgcolor: `${
                                  sprintStatusConfig[sprint.status]?.color
                                }20`,
                                color: sprintStatusConfig[sprint.status]?.color,
                                fontWeight: 600,
                              }}
                            />

                            <Box
                              sx={{
                                display: "flex",
                                alignItems: "center",
                                gap: 0.5,
                              }}
                            >
                              <CalendarToday
                                sx={{ fontSize: 14, color: "text.secondary" }}
                              />
                              <Typography
                                variant="caption"
                                color="text.secondary"
                              >
                                {formatDate(sprint.start_date)} -{" "}
                                {formatDate(sprint.end_date)}
                              </Typography>
                            </Box>

                            {sprint.velocity > 0 && (
                              <Box
                                sx={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 0.5,
                                }}
                              >
                                <TrendingUp
                                  sx={{ fontSize: 14, color: "#6366f1" }}
                                />
                                <Typography
                                  variant="caption"
                                  fontWeight={600}
                                  sx={{ color: "#6366f1" }}
                                >
                                  Velocity: {sprint.velocity}
                                </Typography>
                              </Box>
                            )}
                          </Box>
                        </Box>
                      </Box>
                    </CardContent>
                  </Card>
                ))}
              </Stack>
            )}
          </Box>
        )}

        {activeTab === 2 && (
          <Box>
            {/* Backlog Header with Create Button */}
            <Box
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                mb: 3,
              }}
            >
              <Box>
                <Typography variant="h6" fontWeight={700}>
                  Product Backlog
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {backlogItems.length} ite{backlogItems.length !== 1 ? "ns" : "m"} no backlog
                </Typography>
              </Box>
              <Button
                variant="contained"
                startIcon={<Add />}
                onClick={() => setCreateBacklogModalOpen(true)}
                sx={{
                  px: 3,
                  py: 1,
                  borderRadius: 2,
                  fontWeight: 600,
                  background: "linear-gradient(135deg, #f59e0b 0%, #f97316 100%)",
                  boxShadow: "0 4px 12px rgba(245, 158, 11, 0.3)",
                  "&:hover": {
                    background: "linear-gradient(135deg, #d97706 0%, #ea580c 100%)",
                    boxShadow: "0 6px 16px rgba(245, 158, 11, 0.4)",
                  },
                }}
              >
                Novo Item
              </Button>
            </Box>

            {backlogItems.length === 0 ? (
              <Box
                sx={{
                  textAlign: "center",
                  py: 6,
                  px: 3,
                  borderRadius: 3,
                  bgcolor: "rgba(245, 158, 11, 0.05)",
                  border: "2px dashed rgba(245, 158, 11, 0.2)",
                }}
              >
                <Inventory
                  sx={{ fontSize: 60, color: "#f59e0b", opacity: 0.3, mb: 2 }}
                />
                <Typography variant="h6" fontWeight={700} gutterBottom>
                  Backlog vazio
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                  Adicione itens ao backlog deste projeto
                </Typography>
                <Button
                  variant="outlined"
                  startIcon={<Add />}
                  onClick={() => setCreateBacklogModalOpen(true)}
                  sx={{
                    px: 4,
                    py: 1.5,
                    borderRadius: 2,
                    borderWidth: 2,
                    borderColor: "#f59e0b",
                    color: "#f59e0b",
                    fontWeight: 600,
                    "&:hover": {
                      borderWidth: 2,
                      borderColor: "#f59e0b",
                      bgcolor: "rgba(245, 158, 11, 0.05)",
                    },
                  }}
                >
                  Criar Primeiro Item
                </Button>
              </Box>
            ) : (
              <Stack spacing={2}>
                {backlogItems.map((item) => (
                  <Card
                    key={item.id}
                    elevation={0}
                    onClick={() => handleOpenBacklogItem(item)}
                    sx={{
                      border: "2px solid rgba(99, 102, 241, 0.1)",
                      borderRadius: 3,
                      transition: "all 0.2s",
                      cursor: "pointer",
                      "&:hover": {
                        border: "2px solid rgba(99, 102, 241, 0.3)",
                        boxShadow: "0 4px 12px rgba(99, 102, 241, 0.15)",
                      },
                    }}
                  >
                    <CardContent sx={{ p: 2.5 }}>
                      <Box
                        sx={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <Box sx={{ flex: 1 }}>
                          <Typography
                            variant="body1"
                            fontWeight={600}
                            gutterBottom
                          >
                            {item.title}
                          </Typography>

                          <Box
                            sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}
                          >
                            <Chip
                              label={
                                statusConfig[item.status]?.label || item.status
                              }
                              size="small"
                              sx={{
                                bgcolor: `${
                                  statusConfig[item.status]?.color
                                }20`,
                                color: statusConfig[item.status]?.color,
                                fontWeight: 600,
                                fontSize: "0.7rem",
                              }}
                            />

                            <Chip
                              label={
                                priorityConfig[item.priority]?.label ||
                                item.priority
                              }
                              size="small"
                              icon={<Flag sx={{ fontSize: 14 }} />}
                              sx={{
                                bgcolor: `${
                                  priorityConfig[item.priority]?.color
                                }20`,
                                color: priorityConfig[item.priority]?.color,
                                fontWeight: 600,
                                fontSize: "0.7rem",
                              }}
                            />

                            {item.story_points > 0 && (
                              <Chip
                                label={`${item.story_points} pts`}
                                size="small"
                                icon={<Functions sx={{ fontSize: 14 }} />}
                                sx={{
                                  bgcolor: "rgba(99, 102, 241, 0.1)",
                                  color: "#6366f1",
                                  fontWeight: 600,
                                  fontSize: "0.7rem",
                                }}
                              />
                            )}

                            {item.assigned_to_profile?.full_name && (
                              <Chip
                                label={item.assigned_to_profile.full_name}
                                size="small"
                                icon={<Person sx={{ fontSize: 14 }} />}
                                sx={{
                                  bgcolor: "rgba(16, 185, 129, 0.1)",
                                  color: "#10b981",
                                  fontWeight: 600,
                                  fontSize: "0.7rem",
                                }}
                              />
                            )}
                          </Box>
                        </Box>
                      </Box>
                    </CardContent>
                  </Card>
                ))}
              </Stack>
            )}
          </Box>
        )}

        {/* Process Map Section - At the bottom */}
        <Card
          elevation={0}
          sx={{
            mt: 4,
            border: "2px solid rgba(99, 102, 241, 0.15)",
            borderRadius: 3,
            overflow: "hidden",
          }}
        >
          <Box
            sx={{
              p: 2,
              bgcolor: "rgba(99, 102, 241, 0.05)",
              borderBottom: processMapUrl ? "1px solid rgba(99, 102, 241, 0.1)" : "none",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <ImageIcon sx={{ color: "#6366f1", fontSize: 22 }} />
              <Typography variant="subtitle1" fontWeight={700}>
                Mapa de Processos
              </Typography>
            </Box>
            <Box sx={{ display: "flex", gap: 1 }}>
              {/* Hidden file input */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp"
                onChange={handleImageUpload}
                style={{ display: "none" }}
              />
              {processMapUrl && (
                <Button
                  variant="outlined"
                  size="small"
                  startIcon={<ZoomIn />}
                  onClick={() => setLightboxOpen(true)}
                  sx={{
                    borderColor: "#6366f1",
                    color: "#6366f1",
                    fontWeight: 600,
                    "&:hover": {
                      borderColor: "#4f46e5",
                      bgcolor: "rgba(99, 102, 241, 0.05)",
                    },
                  }}
                >
                  Expandir
                </Button>
              )}
              <Button
                variant="contained"
                size="small"
                startIcon={uploadingImage ? <CircularProgress size={16} color="inherit" /> : (processMapUrl ? <EditIcon /> : <CloudUpload />)}
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingImage}
                sx={{
                  fontWeight: 600,
                  background: processMapUrl
                    ? "linear-gradient(135deg, #f59e0b 0%, #f97316 100%)"
                    : "linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)",
                  boxShadow: processMapUrl
                    ? "0 2px 8px rgba(245, 158, 11, 0.3)"
                    : "0 2px 8px rgba(99, 102, 241, 0.3)",
                  "&:hover": {
                    background: processMapUrl
                      ? "linear-gradient(135deg, #d97706 0%, #ea580c 100%)"
                      : "linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%)",
                  },
                }}
              >
                {uploadingImage ? "Enviando..." : (processMapUrl ? "Alterar" : "Adicionar")}
              </Button>
            </Box>
          </Box>

          {processMapUrl ? (
            <Box
              onClick={() => setLightboxOpen(true)}
              sx={{
                p: 2,
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                bgcolor: "rgba(248, 250, 252, 0.5)",
                cursor: "pointer",
                position: "relative",
                overflow: "hidden",
                transition: "all 0.3s ease",
                "&:hover": {
                  bgcolor: "rgba(99, 102, 241, 0.03)",
                },
                "&:hover .zoom-overlay": {
                  opacity: 1,
                },
              }}
            >
              {/* Hover overlay */}
              <Box
                className="zoom-overlay"
                sx={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  bgcolor: "rgba(99, 102, 241, 0.1)",
                  opacity: 0,
                  transition: "opacity 0.3s ease",
                  zIndex: 1,
                }}
              >
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    bgcolor: "rgba(99, 102, 241, 0.9)",
                    color: "white",
                    px: 3,
                    py: 1.5,
                    borderRadius: 3,
                    boxShadow: "0 4px 20px rgba(99, 102, 241, 0.4)",
                  }}
                >
                  <ZoomIn sx={{ fontSize: 20 }} />
                  <Typography variant="body2" fontWeight={600}>
                    Clique para ampliar
                  </Typography>
                </Box>
              </Box>

              {/* Process Map Image */}
              <Box
                component="img"
                src={processMapUrl}
                alt="Mapa de Processos do Projeto"
                sx={{
                  maxWidth: "100%",
                  maxHeight: 300,
                  objectFit: "contain",
                  borderRadius: 2,
                  boxShadow: "0 2px 8px rgba(0, 0, 0, 0.08)",
                }}
              />
            </Box>
          ) : (
            <Box
              onClick={() => fileInputRef.current?.click()}
              sx={{
                p: 4,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                bgcolor: "rgba(248, 250, 252, 0.5)",
                cursor: "pointer",
                transition: "all 0.3s ease",
                "&:hover": {
                  bgcolor: "rgba(99, 102, 241, 0.05)",
                },
              }}
            >
              <Box
                sx={{
                  width: 60,
                  height: 60,
                  borderRadius: "50%",
                  bgcolor: "rgba(99, 102, 241, 0.1)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  mb: 2,
                }}
              >
                <CloudUpload sx={{ fontSize: 30, color: "#6366f1" }} />
              </Box>
              <Typography variant="body1" fontWeight={600} gutterBottom>
                Nenhum mapa de processos
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Clique para adicionar uma imagem
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ mt: 1 }}>
                JPG, PNG, GIF ou WebP (max. 2MB)
              </Typography>
            </Box>
          )}
        </Card>
      </Box>

      {selectedSprint && (
        <SprintDetailsModal
          open={sprintDetailsOpen}
          onClose={handleCloseSprintDetails}
          sprint={{
            id: selectedSprint.id,
            name: selectedSprint.name,
            project_id: project.id,
            team_id: selectedSprint.team_id,
            start_date: selectedSprint.start_date,
            end_date: selectedSprint.end_date,
          }}
        />
      )}

      {selectedBacklogItem && (
        <CreateBacklogItemModal
          open={backlogItemModalOpen}
          onClose={handleCloseBacklogItem}
          onSuccess={() => {
            handleCloseBacklogItem();
            fetchProjectDetails();
          }}
          item={{
            id: selectedBacklogItem.id,
            title: selectedBacklogItem.title,
            description: selectedBacklogItem.description,
            status: selectedBacklogItem.status,
            priority: selectedBacklogItem.priority,
            story_points: selectedBacklogItem.story_points,
            project_id: project.id,
            assigned_to: selectedBacklogItem.assigned_to,
          }}
        />
      )}

      {/* Create Sprint Modal */}
      <CreateSprintModal
        open={createSprintModalOpen}
        onClose={() => setCreateSprintModalOpen(false)}
        onSuccess={() => {
          setCreateSprintModalOpen(false);
          fetchProjectDetails();
        }}
        defaultProjectId={project.id}
      />

      {/* Create Backlog Item Modal */}
      <CreateBacklogItemModal
        open={createBacklogModalOpen}
        onClose={() => setCreateBacklogModalOpen(false)}
        onSuccess={() => {
          setCreateBacklogModalOpen(false);
          fetchProjectDetails();
        }}
        item={{
          id: "",
          title: "",
          description: "",
          status: "todo",
          priority: "medium",
          story_points: 0,
          project_id: project.id,
          assigned_to: "",
        }}
      />

      {/* Image Lightbox */}
      {processMapUrl && (
        <ImageLightbox
          open={lightboxOpen}
          onClose={() => setLightboxOpen(false)}
          imageUrl={processMapUrl}
          title={`Mapa de Processos - ${project.name}`}
        />
      )}

      {/* Ada Medal Modal */}
      {medalModal &&
        (() => {
          const count = memberTaskCounts[medalModal.id] ?? 0;
          const medal = getMedal(count);
          if (!medal) return null;
          const firstName = getFirstName(medalModal.full_name);
          const adaMessages = {
            bronze: `Medalha de Bronze neste projeto para ${firstName}! 🥉 Com ${count} tarefa${count !== 1 ? "s" : ""} concluída${count !== 1 ? "s" : ""}, fica evidente o comprometimento com as entregas. Cada passo conta — e ${firstName} está claramente no caminho certo!`,
            silver: `Que conquista incrível! 🥈 ${firstName} recebeu a Medalha de Prata de forma mais que merecida: ${count} tarefas concluídas neste projeto revelam dedicação e consistência. ${firstName} é um pilar deste projeto!`,
            gold: `${firstName} atingiu o mais alto nível! 🥇 A Medalha de Ouro celebra ${count} tarefas concluídas neste projeto — um feito que inspira todo o setor. ${firstName} é um verdadeiro exemplo de comprometimento com este projeto. Orgulho!`,
          };
          const glowColor = medal.color;
          const memberRole = roleConfig[medalModal.role] || roleConfig.member;
          return (
            <Dialog
              open
              onClose={() => setMedalModal(null)}
              maxWidth="xs"
              fullWidth
              PaperProps={{
                sx: {
                  borderRadius: 4,
                  overflow: "hidden",
                  boxShadow: "0 24px 60px rgba(0,0,0,0.18), 0 0 0 1px rgba(99,102,241,0.1)",
                },
              }}
            >
              {/* Ada header */}
              <Box
                sx={{
                  background: "linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #a78bfa 100%)",
                  px: 3,
                  py: 2.5,
                  display: "flex",
                  alignItems: "center",
                  gap: 2,
                }}
              >
                <Box
                  sx={{
                    width: 46,
                    height: 46,
                    borderRadius: "50%",
                    overflow: "hidden",
                    border: "2px solid rgba(255,255,255,0.4)",
                    boxShadow: "0 2px 12px rgba(0,0,0,0.25)",
                    flexShrink: 0,
                  }}
                >
                  <video
                    src="/ADA.mp4"
                    autoPlay
                    muted
                    loop
                    playsInline
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </Box>
                <Box sx={{ flex: 1 }}>
                  <Typography variant="subtitle1" fontWeight={800} color="white" sx={{ lineHeight: 1.2 }}>
                    Ada parabeniza:
                  </Typography>
                </Box>
                <Box
                  sx={{
                    fontSize: "2.2rem",
                    filter: `drop-shadow(0 2px 10px ${glowColor}99)`,
                    lineHeight: 1,
                  }}
                >
                  {medal.emoji}
                </Box>
              </Box>

              {/* Content */}
              <Box sx={{ p: 3 }}>
                {/* Member row */}
                <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 2.5 }}>
                  <Avatar
                    src={medalModal.avatar_url ?? undefined}
                    alt={medalModal.full_name}
                    sx={{
                      width: 40,
                      height: 40,
                      bgcolor: memberRole.color,
                      fontWeight: 700,
                      fontSize: "0.9rem",
                      border: `2px solid ${alpha(glowColor, 0.4)}`,
                      boxShadow: `0 0 12px ${alpha(glowColor, 0.35)}`,
                    }}
                  >
                    {medalModal.full_name?.charAt(0)?.toUpperCase() ?? "?"}
                  </Avatar>
                  <Box>
                    <Typography variant="body2" fontWeight={700}>
                      {medalModal.full_name}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {memberRole.label}
                    </Typography>
                  </Box>
                  <Chip
                    label={`${count} tarefas`}
                    size="small"
                    sx={{
                      ml: "auto",
                      bgcolor: alpha(glowColor, 0.12),
                      color: glowColor,
                      fontWeight: 700,
                      border: `1px solid ${alpha(glowColor, 0.3)}`,
                      fontSize: "0.72rem",
                    }}
                  />
                </Box>

                {/* Speech bubble */}
                <Box
                  sx={{
                    bgcolor: "rgba(99,102,241,0.05)",
                    border: "1px solid rgba(99,102,241,0.14)",
                    borderRadius: 3,
                    p: 2.5,
                    position: "relative",
                    "&::before": {
                      content: '""',
                      position: "absolute",
                      top: -8,
                      left: 20,
                      width: 14,
                      height: 14,
                      bgcolor: "rgba(99,102,241,0.05)",
                      border: "1px solid rgba(99,102,241,0.14)",
                      borderRight: "none",
                      borderBottom: "none",
                      transform: "rotate(45deg)",
                    },
                  }}
                >
                  <Typography variant="body2" sx={{ lineHeight: 1.8, color: "text.primary" }}>
                    {adaMessages[medal.tier]}
                  </Typography>
                </Box>
              </Box>
            </Dialog>
          );
        })()}

      {/* Tasks by Status Modal */}
      <TasksByStatusModal
        open={statusModalOpen}
        onClose={() => {
          setStatusModalOpen(false);
          setSelectedStatus(null);
        }}
        status={selectedStatus?.key || null}
        statusLabel={selectedStatus?.label || ""}
        statusColor={selectedStatus?.color || "#6366f1"}
        projectId={project.id}
      />
    </Modal>
  );
}
