import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  Autocomplete,
  TextField,
  Button,
  MenuItem,
  Box,
  Stack,
  InputAdornment,
  CircularProgress,
  FormControl,
  InputLabel,
  Select,
  OutlinedInput,
  Chip,
  Typography,
  Checkbox,
  ListItemText,
  LinearProgress,
  IconButton,
  Avatar,
  Switch,
  Tooltip,
  Divider,
  alpha,
} from "@mui/material";
import {
  Assignment,
  CalendarToday,
  Description,
  TrendingUp,
  Groups,
  CloudUpload,
  CheckCircle,
  Error as ErrorIcon,
  Close,
  Image as ImageIcon,
  Insights,
  PersonAdd,
  Person,
} from "@mui/icons-material";
import { OnHoldReasonField } from "@/components/ui";
import toast from "react-hot-toast";
import Modal from "./Modal";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/contexts/AuthContext";
import { notifyProjectTeamMembers, notifyProjectOnHold } from "@/services/humandService";

interface Team {
  id: string;
  name: string;
}

interface TeamMemberRow {
  teamId: string;
  userId: string;
  role: string;
  fullName: string;
  avatarUrl: string | null;
}

interface ProjectParticipant {
  userId: string;
  userName: string;
  avatarUrl: string | null;
  roles: string[];
  included: boolean;
  fromTeamId: string;
  fromTeamName: string;
}

interface UserSearchResult {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
}

const roleOptions = [
  { value: "responsavel",   label: "Responsável",   color: "#f59e0b" },
  { value: "product_owner", label: "Product Owner", color: "#6366f1" },
  { value: "scrum_master",  label: "Scrum Master",  color: "#8b5cf6" },
  { value: "developer",     label: "Developer",     color: "#10b981" },
  { value: "stakeholder",   label: "Stakeholder",   color: "#6b7280" },
];

const ROLE_PRIORITY = ["responsavel", "product_owner", "scrum_master", "developer", "stakeholder"];

const getPrimaryRole = (roles: string[]): string => {
  for (const r of ROLE_PRIORITY) {
    if (roles.includes(r)) return r;
  }
  return roles[0] ?? "developer";
};

interface CreateProjectModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

type UploadStatus = "idle" | "dragging" | "uploading" | "success" | "error";

const statusOptions = [
  { value: "active", label: "Ativo", color: "#10b981" },
  { value: "on-hold", label: "Em Espera", color: "#f59e0b" },
  { value: "completed", label: "Concluído", color: "#6366f1" },
  { value: "archived", label: "Arquivado", color: "#6b7280" },
];

export default function CreateProjectModal({
  open,
  onClose,
  onSuccess,
}: CreateProjectModalProps) {
  const { user } = useAuth();
  const [loading, setLoading] = useState(false);
  const [teams, setTeams] = useState<Team[]>([]);
  const [teamsLoading, setTeamsLoading] = useState(false);
  const [selectedTeams, setSelectedTeams] = useState<string[]>([]);
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    status: "active",
    start_date: "",
    end_date: "",
    strategic_planning: null as boolean | null,
    on_hold_reason: "",
  });

  // Image upload state
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<UploadStatus>("idle");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // All member rows for teams accessible to this user — loaded once with fetchTeams
  const [allTeamMembers, setAllTeamMembers] = useState<TeamMemberRow[]>([]);
  // Per-user overrides: roles and included status set by the user in the form
  const [participantOverrides, setParticipantOverrides] = useState<
    Record<string, { roles?: string[]; included?: boolean }>
  >({});
  // Individually-added users (not from any selected team)
  const [extraParticipants, setExtraParticipants] = useState<TeamMemberRow[]>([]);
  const [userSearchInput, setUserSearchInput] = useState("");
  const [userSearchOptions, setUserSearchOptions] = useState<UserSearchResult[]>([]);
  const [userSearchLoading, setUserSearchLoading] = useState(false);

  // Fetch teams when modal opens
  useEffect(() => {
    if (open) {
      fetchTeams();
    }
  }, [open]);

  // Cleanup image preview URL on unmount
  useEffect(() => {
    return () => {
      if (imagePreview) {
        URL.revokeObjectURL(imagePreview);
      }
    };
  }, [imagePreview]);

  // Derived synchronously — no async, no useEffect, no race conditions
  const projectParticipants = useMemo<ProjectParticipant[]>(() => {
    const teamSet = new Set(selectedTeams);
    const teamNameMap = new Map(teams.map((t) => [t.id, t.name]));
    const seen = new Set<string>();
    const items: ProjectParticipant[] = [];

    // Team members from selected teams
    allTeamMembers
      .filter((tm) => teamSet.has(tm.teamId))
      .forEach((tm) => {
        if (seen.has(tm.userId)) return; // first team wins for duplicates
        seen.add(tm.userId);
        const ov = participantOverrides[tm.userId] ?? {};
        items.push({
          userId: tm.userId,
          userName: tm.fullName || "Sem nome",
          avatarUrl: tm.avatarUrl,
          roles: ov.roles ?? [tm.role ?? "developer"],
          included: ov.included ?? true,
          fromTeamId: tm.teamId,
          fromTeamName: teamNameMap.get(tm.teamId) ?? "Time",
        });
      });

    // Individually-added participants (outside any team)
    extraParticipants.forEach((ep) => {
      if (seen.has(ep.userId)) return;
      seen.add(ep.userId);
      const ov = participantOverrides[ep.userId] ?? {};
      items.push({
        userId: ep.userId,
        userName: ep.fullName || "Sem nome",
        avatarUrl: ep.avatarUrl,
        roles: ov.roles ?? [ep.role ?? "developer"],
        included: ov.included ?? true,
        fromTeamId: "",
        fromTeamName: "Individual",
      });
    });

    return items.sort((a, b) => {
      const pa = ROLE_PRIORITY.indexOf(getPrimaryRole(a.roles));
      const pb = ROLE_PRIORITY.indexOf(getPrimaryRole(b.roles));
      const sa = pa === -1 ? 99 : pa;
      const sb = pb === -1 ? 99 : pb;
      if (sa !== sb) return sa - sb;
      return a.userName.localeCompare(b.userName);
    });
  }, [selectedTeams, allTeamMembers, teams, participantOverrides, extraParticipants]);

  const fetchTeams = async () => {
    setTeamsLoading(true);
    try {
      // ── 1. Which teams can this user see? ──
      const { data: userTeamMembers, error: memberError } = await supabase
        .from("team_members")
        .select("team_id")
        .eq("user_id", user?.id);

      if (memberError) throw memberError;

      const userTeamIds = userTeamMembers?.map((tm: any) => tm.team_id) || [];

      let resolvedTeams: Team[] = [];
      if (userTeamIds.length === 0) {
        const { data: allTeams, error: teamsError } = await supabase
          .from("teams")
          .select("id, name")
          .order("name");
        if (teamsError) throw teamsError;
        resolvedTeams = allTeams || [];
      } else {
        const { data: userTeams, error: teamsError } = await supabase
          .from("teams")
          .select("id, name")
          .in("id", userTeamIds)
          .order("name");
        if (teamsError) throw teamsError;
        resolvedTeams = userTeams || [];
      }
      setTeams(resolvedTeams);

      // ── 2. Eagerly load all member rows for those teams ──
      //    This powers the synchronous participant list — no extra fetch on select.
      if (resolvedTeams.length > 0) {
        const teamIds = resolvedTeams.map((t) => t.id);

        const { data: memberRows, error: mErr } = await supabase
          .from("team_members")
          .select("team_id, user_id, role")
          .in("team_id", teamIds);

        if (mErr) throw mErr;

        const rows = memberRows || [];
        const uniqueUserIds = [...new Set(rows.map((r: any) => r.user_id))];

        let profileMap = new Map<string, any>();
        if (uniqueUserIds.length > 0) {
          const { data: profileRows, error: pErr } = await supabase
            .from("profiles")
            .select("id, full_name, avatar_url")
            .in("id", uniqueUserIds);

          if (pErr) throw pErr;
          (profileRows || []).forEach((p: any) => profileMap.set(p.id, p));
        }

        setAllTeamMembers(
          rows.map((r: any) => {
            const p = profileMap.get(r.user_id) ?? {};
            return {
              teamId: r.team_id,
              userId: r.user_id,
              role: r.role ?? "developer",
              fullName: p.full_name ?? "Sem nome",
              avatarUrl: p.avatar_url ?? null,
            };
          }),
        );
      }
    } catch (error) {
      console.error("Error fetching teams:", error);
      toast.error("Erro ao carregar setores");
    } finally {
      setTeamsLoading(false);
    }
  };

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  // Image upload handlers
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setUploadStatus("dragging");
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setUploadStatus("idle");
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setUploadStatus("idle");

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      handleFileSelect(files[0]);
    }
  }, []);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      handleFileSelect(files[0]);
    }
  };

  const handleFileSelect = (file: File) => {
    // Validate file type
    const validTypes = ["image/jpeg", "image/png", "image/gif", "image/webp"];
    if (!validTypes.includes(file.type)) {
      setUploadError("Formato inválido. Use JPG, PNG, GIF ou WebP.");
      setUploadStatus("error");
      return;
    }

    // Validate file size (2MB max)
    if (file.size > 2 * 1024 * 1024) {
      setUploadError("Arquivo muito grande. Máximo 2MB.");
      setUploadStatus("error");
      return;
    }

    // Clear previous preview
    if (imagePreview) {
      URL.revokeObjectURL(imagePreview);
    }

    // Create preview
    const previewUrl = URL.createObjectURL(file);
    setImageFile(file);
    setImagePreview(previewUrl);
    setUploadStatus("success");
    setUploadError(null);
  };

  const handleRemoveImage = () => {
    if (imagePreview) {
      URL.revokeObjectURL(imagePreview);
    }
    setImageFile(null);
    setImagePreview(null);
    setUploadStatus("idle");
    setUploadError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const uploadImageToStorage = async (projectId: string): Promise<string | null> => {
    if (!imageFile) return null;

    setUploadStatus("uploading");
    setUploadProgress(0);

    try {
      const fileExt = imageFile.name.split(".").pop();
      const fileName = `${projectId}/process-map-${Date.now()}.${fileExt}`;

      // Simulate progress (since Supabase doesn't provide real-time progress)
      const progressInterval = setInterval(() => {
        setUploadProgress((prev) => Math.min(prev + 20, 90));
      }, 200);

      const { data, error } = await supabase.storage
        .from("project-images")
        .upload(fileName, imageFile, {
          cacheControl: "3600",
          upsert: true,
        });

      clearInterval(progressInterval);
      setUploadProgress(100);

      if (error) throw error;

      // Get public URL
      const { data: publicUrlData } = supabase.storage
        .from("project-images")
        .getPublicUrl(data.path);

      return publicUrlData.publicUrl;
    } catch (error) {
      console.error("Error uploading image:", error);
      setUploadStatus("error");
      setUploadError("Erro ao fazer upload da imagem");
      return null;
    }
  };

  const toggleParticipant = (userId: string) => {
    setParticipantOverrides((prev) => {
      const current = prev[userId] ?? {};
      const currentIncluded = current.included ?? true;
      return { ...prev, [userId]: { ...current, included: !currentIncluded } };
    });
  };

  const updateRoles = (userId: string, newRoles: string[]) => {
    if (newRoles.length === 0) return; // must keep at least one role
    setParticipantOverrides((prev) => {
      const next = { ...prev };
      if (newRoles.includes("responsavel")) {
        projectParticipants.forEach((p) => {
          if (p.userId !== userId && p.roles.includes("responsavel")) {
            next[p.userId] = {
              ...(next[p.userId] ?? {}),
              roles: (next[p.userId]?.roles ?? p.roles).filter((r) => r !== "responsavel"),
            };
          }
        });
      }
      next[userId] = { ...(next[userId] ?? {}), roles: newRoles };
      return next;
    });
  };

  const toggleAllParticipants = (included: boolean) => {
    const updates: Record<string, { roles?: string[]; included: boolean }> = {};
    projectParticipants.forEach((p) => {
      updates[p.userId] = { ...(participantOverrides[p.userId] ?? {}), included };
    });
    setParticipantOverrides((prev) => ({ ...prev, ...updates }));
  };

  const handleUserSearch = (query: string) => {
    setUserSearchInput(query);
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    if (!query || query.length < 2) {
      setUserSearchOptions([]);
      return;
    }
    searchTimeoutRef.current = setTimeout(() => searchUsers(query), 300);
  };

  const searchUsers = async (query: string) => {
    setUserSearchLoading(true);
    try {
      const { data } = await supabase
        .from("profiles")
        .select("id, full_name, avatar_url")
        .ilike("full_name", `%${query}%`)
        .limit(10);
      const alreadyListed = new Set(projectParticipants.map((p) => p.userId));
      setUserSearchOptions(
        (data || []).filter((u: any) => !alreadyListed.has(u.id))
      );
    } catch {
      setUserSearchOptions([]);
    } finally {
      setUserSearchLoading(false);
    }
  };

  const addIndividualUser = (user: UserSearchResult) => {
    setExtraParticipants((prev) => [
      ...prev,
      {
        teamId: "",
        userId: user.id,
        role: "developer",
        fullName: user.full_name || "Sem nome",
        avatarUrl: user.avatar_url,
      },
    ]);
    setUserSearchInput("");
    setUserSearchOptions([]);
  };

  const getRoleConfig = (role: string) =>
    roleOptions.find((r) => r.value === role) ?? roleOptions[3];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name.trim()) {
      toast.error("Por favor, informe o nome do projeto");
      return;
    }

    if (formData.strategic_planning === null) {
      toast.error("Informe se o projeto pertence ao Planejamento Estratégico");
      return;
    }

    if (selectedTeams.length === 0) {
      toast.error("Por favor, selecione pelo menos um setor para o projeto");
      return;
    }

    if (formData.status === "on-hold" && !formData.on_hold_reason.trim()) {
      toast.error("Informe o motivo para criar o projeto em espera");
      return;
    }

    setLoading(true);

    try {
      // Create the project first
      const { data: projectData, error: projectError } = await supabase
        .from("projects")
        .insert([
          {
            name: formData.name,
            description: formData.description,
            status: formData.status,
            start_date: formData.start_date || null,
            end_date: formData.end_date || null,
            created_by: user?.id,
            strategic_planning: formData.strategic_planning,
            on_hold_reason: formData.status === "on-hold" ? formData.on_hold_reason.trim() : null,
          },
        ])
        .select("id")
        .single();

      if (projectError) throw projectError;

      // Upload image if selected
      let mappingProcessUrl = null;
      if (imageFile && projectData?.id) {
        mappingProcessUrl = await uploadImageToStorage(projectData.id);

        // Update project with image URL
        if (mappingProcessUrl) {
          const { error: updateError } = await supabase
            .from("projects")
            .update({ mapping_process_url: mappingProcessUrl })
            .eq("id", projectData.id);

          if (updateError) {
            console.error("Error updating project with image URL:", updateError);
          }
        }
      }

      // If teams are selected, create project_teams associations
      if (selectedTeams.length > 0 && projectData?.id) {
        const projectTeamsData = selectedTeams.map((teamId) => ({
          project_id: projectData.id,
          team_id: teamId,
        }));

        const { error: projectTeamsError } = await supabase
          .from("project_teams")
          .insert(projectTeamsData);

        if (projectTeamsError) {
          console.error("Error creating project teams:", projectTeamsError);
          // Don't throw - project was created successfully
          toast.error("Projeto criado, mas houve erro ao associar setores");
        }
      }

      // Insert project-level participation records
      const includedParticipants = projectParticipants.filter((p) => p.included);
      if (includedParticipants.length > 0 && projectData?.id) {
        const membersToInsert = includedParticipants.map((p) => ({
          project_id: projectData.id,
          user_id: p.userId,
          role: p.roles.join(","),
        }));
        const { error: membersError } = await supabase
          .from("project_members")
          .insert(membersToInsert);
        if (membersError) {
          console.error("Error saving project members:", membersError);
        }
      }

      // Ada notifications — fire-and-forget
      notifyProjectTeamMembers({
        teamIds: selectedTeams,
        projectName: formData.name,
        projectDescription: formData.description ?? '',
      });

      // If project is created directly as "Em Espera", also send the on-hold notification
      if (formData.status === "on-hold" && projectData?.id) {
        notifyProjectOnHold({
          projectId: projectData.id,
          projectName: formData.name,
          reason: formData.on_hold_reason.trim(),
        });
      }

      toast.success("Projeto criado com sucesso!");
      resetForm();
      onSuccess();
      onClose();
    } catch (error) {
      console.error("Error creating project:", error);
      toast.error("Erro ao criar projeto");
    } finally {
      setLoading(false);
    }
  };

  const resetForm = () => {
    setFormData({
      name: "",
      description: "",
      status: "active",
      start_date: "",
      end_date: "",
      strategic_planning: null,
      on_hold_reason: "",
    });
    setSelectedTeams([]);
    setParticipantOverrides({});
    setExtraParticipants([]);
    setUserSearchInput("");
    setUserSearchOptions([]);
    handleRemoveImage();
  };

  const getDropzoneStyles = () => {
    const baseStyles = {
      border: "2px dashed",
      borderRadius: 3,
      p: 3,
      textAlign: "center" as const,
      cursor: "pointer",
      transition: "all 0.3s ease",
      position: "relative" as const,
      overflow: "hidden",
    };

    switch (uploadStatus) {
      case "dragging":
        return {
          ...baseStyles,
          borderColor: "#6366f1",
          bgcolor: "rgba(99, 102, 241, 0.1)",
          transform: "scale(1.02)",
        };
      case "success":
        return {
          ...baseStyles,
          borderColor: "#10b981",
          bgcolor: "rgba(16, 185, 129, 0.05)",
        };
      case "error":
        return {
          ...baseStyles,
          borderColor: "#ef4444",
          bgcolor: "rgba(239, 68, 68, 0.05)",
        };
      case "uploading":
        return {
          ...baseStyles,
          borderColor: "#6366f1",
          bgcolor: "rgba(99, 102, 241, 0.05)",
        };
      default:
        return {
          ...baseStyles,
          borderColor: "rgba(99, 102, 241, 0.3)",
          bgcolor: "rgba(99, 102, 241, 0.02)",
          "&:hover": {
            borderColor: "#6366f1",
            bgcolor: "rgba(99, 102, 241, 0.05)",
          },
        };
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Criar Novo Projeto"
      maxWidth="md"
    >
      <form onSubmit={handleSubmit}>
        <Stack spacing={3} sx={{ pt: 2 }}>
          <TextField
            fullWidth
            label="Nome do Projeto"
            value={formData.name}
            onChange={(e) => handleChange("name", e.target.value)}
            required
            placeholder="Ex: Sistema de Gestão Financeira"
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Assignment sx={{ color: "#6366f1" }} />
                </InputAdornment>
              ),
            }}
            sx={{
              "& .MuiOutlinedInput-root": {
                fontSize: "1.1rem",
                fontWeight: 500,
              },
            }}
          />

          <TextField
            fullWidth
            label="Descrição"
            value={formData.description}
            onChange={(e) => handleChange("description", e.target.value)}
            multiline
            rows={4}
            placeholder="Descreva os objetivos e escopo do projeto..."
            InputProps={{
              startAdornment: (
                <InputAdornment
                  position="start"
                  sx={{ alignSelf: "flex-start", mt: 2 }}
                >
                  <Description sx={{ color: "#6366f1" }} />
                </InputAdornment>
              ),
            }}
          />

          {/* Process Map Upload Section */}
          <Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
              <ImageIcon sx={{ color: "#6366f1", fontSize: 20 }} />
              <Typography variant="body2" fontWeight={600} color="text.secondary">
                Mapa de Processos
              </Typography>
              <Chip
                label="Opcional"
                size="small"
                sx={{
                  height: 20,
                  fontSize: "0.65rem",
                  bgcolor: "rgba(107, 114, 128, 0.1)",
                  color: "#6b7280",
                }}
              />
            </Box>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp"
              onChange={handleFileInputChange}
              style={{ display: "none" }}
            />

            {!imagePreview ? (
              <Box
                onClick={() => fileInputRef.current?.click()}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                sx={getDropzoneStyles()}
              >
                {uploadStatus === "uploading" ? (
                  <Box>
                    <CircularProgress size={40} sx={{ color: "#6366f1", mb: 2 }} />
                    <Typography variant="body2" fontWeight={600} sx={{ mb: 1 }}>
                      Fazendo upload...
                    </Typography>
                    <LinearProgress
                      variant="determinate"
                      value={uploadProgress}
                      sx={{
                        height: 6,
                        borderRadius: 3,
                        bgcolor: "rgba(99, 102, 241, 0.1)",
                        "& .MuiLinearProgress-bar": {
                          bgcolor: "#6366f1",
                          borderRadius: 3,
                        },
                      }}
                    />
                  </Box>
                ) : uploadStatus === "error" ? (
                  <Box>
                    <ErrorIcon sx={{ fontSize: 40, color: "#ef4444", mb: 1 }} />
                    <Typography variant="body2" color="error" fontWeight={600}>
                      {uploadError}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Clique para tentar novamente
                    </Typography>
                  </Box>
                ) : (
                  <Box>
                    <Box
                      sx={{
                        width: 60,
                        height: 60,
                        borderRadius: "50%",
                        bgcolor: "rgba(99, 102, 241, 0.1)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        mx: "auto",
                        mb: 2,
                        transition: "all 0.3s",
                        ...(uploadStatus === "dragging" && {
                          bgcolor: "rgba(99, 102, 241, 0.2)",
                          transform: "scale(1.1)",
                        }),
                      }}
                    >
                      <CloudUpload
                        sx={{
                          fontSize: 30,
                          color: "#6366f1",
                          transition: "all 0.3s",
                          ...(uploadStatus === "dragging" && {
                            transform: "translateY(-3px)",
                          }),
                        }}
                      />
                    </Box>
                    <Typography variant="body1" fontWeight={600} gutterBottom>
                      {uploadStatus === "dragging"
                        ? "Solte a imagem aqui"
                        : "Arraste e solte uma imagem"}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      ou clique para selecionar
                    </Typography>
                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: "block", mt: 1 }}
                    >
                      JPG, PNG, GIF ou WebP (máx. 2MB)
                    </Typography>
                  </Box>
                )}
              </Box>
            ) : (
              <Box
                sx={{
                  position: "relative",
                  borderRadius: 3,
                  overflow: "hidden",
                  border: "2px solid rgba(16, 185, 129, 0.3)",
                  bgcolor: "rgba(16, 185, 129, 0.02)",
                }}
              >
                {/* Success indicator */}
                <Box
                  sx={{
                    position: "absolute",
                    top: 12,
                    left: 12,
                    display: "flex",
                    alignItems: "center",
                    gap: 0.5,
                    bgcolor: "rgba(16, 185, 129, 0.9)",
                    color: "white",
                    px: 1.5,
                    py: 0.5,
                    borderRadius: 2,
                    zIndex: 2,
                  }}
                >
                  <CheckCircle sx={{ fontSize: 16 }} />
                  <Typography variant="caption" fontWeight={600}>
                    Imagem selecionada
                  </Typography>
                </Box>

                {/* Remove button */}
                <IconButton
                  onClick={handleRemoveImage}
                  sx={{
                    position: "absolute",
                    top: 8,
                    right: 8,
                    bgcolor: "rgba(0, 0, 0, 0.6)",
                    color: "white",
                    zIndex: 2,
                    "&:hover": {
                      bgcolor: "rgba(239, 68, 68, 0.9)",
                    },
                  }}
                >
                  <Close />
                </IconButton>

                {/* Image preview */}
                <Box
                  sx={{
                    p: 2,
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                  }}
                >
                  <Box
                    component="img"
                    src={imagePreview}
                    alt="Preview do mapa de processos"
                    sx={{
                      maxWidth: "100%",
                      maxHeight: 250,
                      objectFit: "contain",
                      borderRadius: 2,
                      boxShadow: "0 4px 12px rgba(0, 0, 0, 0.1)",
                    }}
                  />
                </Box>

                {/* File info */}
                <Box
                  sx={{
                    p: 2,
                    borderTop: "1px solid rgba(16, 185, 129, 0.2)",
                    bgcolor: "rgba(16, 185, 129, 0.05)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <ImageIcon sx={{ fontSize: 18, color: "#10b981" }} />
                    <Typography variant="body2" fontWeight={500}>
                      {imageFile?.name}
                    </Typography>
                  </Box>
                  <Typography variant="caption" color="text.secondary">
                    {imageFile && (imageFile.size / 1024 / 1024).toFixed(2)} MB
                  </Typography>
                </Box>
              </Box>
            )}

            <Typography
              variant="caption"
              color="text.secondary"
              sx={{ display: "block", mt: 1 }}
            >
              Faça upload de um diagrama ou fluxograma do processo do projeto.
            </Typography>
          </Box>

          {/* Planejamento Estratégico */}
          <Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
              <Insights sx={{ color: "#6366f1", fontSize: 20 }} />
              <Typography variant="body2" fontWeight={600} color="text.secondary">
                Planejamento Estratégico
              </Typography>
              <Chip
                label="Obrigatório"
                size="small"
                sx={{
                  height: 20,
                  fontSize: "0.65rem",
                  bgcolor: "rgba(239, 68, 68, 0.1)",
                  color: "#ef4444",
                }}
              />
            </Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mb: 1.5 }}>
              Este projeto pertence ao Planejamento Estratégico da organização?
            </Typography>
            <Box sx={{ display: "flex", gap: 1.5 }}>
              {[
                { value: true, label: "Sim", color: "#10b981", bg: "rgba(16,185,129,0.08)", bgActive: "rgba(16,185,129,0.15)", border: "rgba(16,185,129,0.3)", borderActive: "#10b981" },
                { value: false, label: "Não", color: "#6b7280", bg: "rgba(107,114,128,0.06)", bgActive: "rgba(107,114,128,0.12)", border: "rgba(107,114,128,0.2)", borderActive: "#6b7280" },
              ].map((opt) => {
                const isSelected = formData.strategic_planning === opt.value;
                return (
                  <Box
                    key={String(opt.value)}
                    onClick={() => setFormData((prev) => ({ ...prev, strategic_planning: opt.value }))}
                    sx={{
                      flex: 1,
                      py: 1.5,
                      borderRadius: 2,
                      border: "2px solid",
                      borderColor: isSelected ? opt.borderActive : opt.border,
                      background: isSelected ? opt.bgActive : opt.bg,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 1,
                      cursor: "pointer",
                      transition: "all 0.18s ease",
                      "&:hover": { borderColor: opt.borderActive, background: opt.bgActive },
                    }}
                  >
                    <Box
                      sx={{
                        width: 8, height: 8, borderRadius: "50%",
                        bgcolor: isSelected ? opt.color : "transparent",
                        border: "2px solid",
                        borderColor: isSelected ? opt.color : opt.border,
                        transition: "all 0.18s ease",
                      }}
                    />
                    <Typography variant="body2" sx={{ fontWeight: isSelected ? 700 : 500, color: isSelected ? opt.color : "text.secondary" }}>
                      {opt.label}
                    </Typography>
                  </Box>
                );
              })}
            </Box>
            {formData.strategic_planning === null && (
              <Typography variant="caption" color="error" sx={{ display: "block", mt: 0.75 }}>
                Selecione uma opção para continuar.
              </Typography>
            )}
          </Box>

          <Box>
            <TextField
              fullWidth
              select
              label="Status"
              value={formData.status}
              onChange={(e) => handleChange("status", e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <TrendingUp sx={{ color: "#6366f1" }} />
                  </InputAdornment>
                ),
              }}
            >
              {statusOptions.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    <Box
                      sx={{
                        width: 12,
                        height: 12,
                        borderRadius: "50%",
                        backgroundColor: option.color,
                      }}
                    />
                    {option.label}
                  </Box>
                </MenuItem>
              ))}
            </TextField>

            <OnHoldReasonField
              visible={formData.status === "on-hold"}
              value={formData.on_hold_reason}
              onChange={(v) => handleChange("on_hold_reason", v)}
            />
          </Box>

          {/* Team Selection */}
          <Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
              <Groups sx={{ color: "#6366f1", fontSize: 20 }} />
              <Typography variant="body2" fontWeight={600} color="text.secondary">
                Setores Responsáveis
              </Typography>
              <Chip
                label="Obrigatório"
                size="small"
                sx={{
                  height: 20,
                  fontSize: "0.65rem",
                  bgcolor: "rgba(239, 68, 68, 0.1)",
                  color: "#ef4444",
                }}
              />
            </Box>
            <FormControl fullWidth error={selectedTeams.length === 0}>
              <InputLabel
                id="teams-select-label"
                sx={{
                  "&.Mui-focused": { color: selectedTeams.length === 0 ? "#ef4444" : "#6366f1" },
                }}
              >
                Selecione os setores *
              </InputLabel>
              <Select
                labelId="teams-select-label"
                multiple
                value={selectedTeams}
                onChange={(e) => setSelectedTeams(e.target.value as string[])}
                input={<OutlinedInput label="Selecione os setores *" />}
                disabled={teamsLoading}
                renderValue={(selected) => (
                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                    {(selected as string[]).map((value) => {
                      const team = teams.find((t) => t.id === value);
                      return (
                        <Chip
                          key={value}
                          label={team?.name || value}
                          size="small"
                          onDelete={() => {
                            setSelectedTeams((prev) =>
                              prev.filter((id) => id !== value)
                            );
                          }}
                          onMouseDown={(e) => e.stopPropagation()}
                          sx={{
                            bgcolor: "rgba(99, 102, 241, 0.1)",
                            color: "#6366f1",
                            fontWeight: 600,
                            "& .MuiChip-deleteIcon": {
                              color: "#6366f1",
                              "&:hover": {
                                color: "#4f46e5",
                              },
                            },
                          }}
                        />
                      );
                    })}
                  </Box>
                )}
                MenuProps={{
                  PaperProps: {
                    sx: {
                      maxHeight: 300,
                    },
                  },
                }}
                sx={{
                  borderRadius: 2,
                  "&:hover .MuiOutlinedInput-notchedOutline": {
                    borderColor: "#6366f1",
                  },
                  "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
                    borderColor: "#6366f1",
                  },
                }}
              >
                {teamsLoading ? (
                  <MenuItem disabled>
                    <CircularProgress size={20} sx={{ mr: 1 }} />
                    Carregando setores...
                  </MenuItem>
                ) : teams.length === 0 ? (
                  <MenuItem disabled>
                    <Typography variant="body2" color="text.secondary">
                      Nenhum setor disponível
                    </Typography>
                  </MenuItem>
                ) : (
                  teams.map((team) => (
                    <MenuItem key={team.id} value={team.id}>
                      <Checkbox
                        checked={selectedTeams.indexOf(team.id) > -1}
                        sx={{
                          color: "#6366f1",
                          "&.Mui-checked": {
                            color: "#6366f1",
                          },
                        }}
                      />
                      <ListItemText primary={team.name} />
                    </MenuItem>
                  ))
                )}
              </Select>
            </FormControl>
            <Typography
              variant="caption"
              color={selectedTeams.length === 0 ? "error" : "text.secondary"}
              sx={{ display: "block", mt: 1 }}
            >
              {selectedTeams.length === 0
                ? "É necessário selecionar pelo menos um setor para criar o projeto."
                : "Somente membros destes setores terão acesso ao projeto."}
            </Typography>
          </Box>

          {/* ───────────────────────────────────────────────────
              Equipe do Projeto
          ─────────────────────────────────────────────────── */}
          <Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5 }}>
              <PersonAdd sx={{ color: "#6366f1", fontSize: 20 }} />
              <Typography variant="body2" fontWeight={600} color="text.secondary">
                Equipe do Projeto
              </Typography>
              <Chip
                label="Opcional"
                size="small"
                sx={{
                  height: 20,
                  fontSize: "0.65rem",
                  bgcolor: "rgba(107, 114, 128, 0.1)",
                  color: "#6b7280",
                }}
              />
            </Box>

            {selectedTeams.length === 0 && projectParticipants.length === 0 && !teamsLoading ? (
              /* Placeholder when no teams are selected and no individual participants */
              <Box
                sx={{
                  border: "1.5px dashed rgba(99,102,241,0.2)",
                  borderRadius: 2.5,
                  py: 3,
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  gap: 0.5,
                  bgcolor: "rgba(99,102,241,0.015)",
                }}
              >
                <Groups sx={{ fontSize: 32, color: "rgba(99,102,241,0.3)" }} />
                <Typography variant="body2" color="text.disabled" fontWeight={500}>
                  Selecione os setores acima
                </Typography>
                <Typography variant="caption" color="text.disabled">
                  Os membros aparecerão aqui para você configurar a participação
                </Typography>
              </Box>
            ) : teamsLoading ? (
              /* Loading skeletons while teams + members are being fetched */
              <Box
                sx={{
                  border: "1.5px solid rgba(99,102,241,0.15)",
                  borderRadius: 2.5,
                  overflow: "hidden",
                }}
              >
                {[...Array(3)].map((_, i) => (
                  <Box
                    key={i}
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: 1.5,
                      px: 2,
                      py: 1.5,
                      borderBottom: i < 2 ? "1px solid rgba(0,0,0,0.05)" : "none",
                    }}
                  >
                    <Box
                      sx={{
                        width: 36,
                        height: 36,
                        borderRadius: "50%",
                        bgcolor: "rgba(99,102,241,0.08)",
                        flexShrink: 0,
                      }}
                    />
                    <Box sx={{ flex: 1 }}>
                      <Box
                        sx={{
                          height: 12,
                          width: "40%",
                          borderRadius: 1,
                          bgcolor: "rgba(0,0,0,0.07)",
                          mb: 0.75,
                        }}
                      />
                      <Box
                        sx={{
                          height: 10,
                          width: "25%",
                          borderRadius: 1,
                          bgcolor: "rgba(0,0,0,0.05)",
                        }}
                      />
                    </Box>
                    <Box
                      sx={{
                        width: 130,
                        height: 32,
                        borderRadius: 1,
                        bgcolor: "rgba(0,0,0,0.05)",
                      }}
                    />
                    <Box
                      sx={{
                        width: 40,
                        height: 22,
                        borderRadius: 10,
                        bgcolor: "rgba(0,0,0,0.05)",
                      }}
                    />
                  </Box>
                ))}
              </Box>
            ) : projectParticipants.length === 0 ? (
              /* No members found in the selected teams */
              <Box
                sx={{
                  border: "1.5px dashed rgba(99,102,241,0.2)",
                  borderRadius: 2.5,
                  py: 3,
                  textAlign: "center",
                  bgcolor: "rgba(99,102,241,0.015)",
                }}
              >
                <Typography variant="body2" color="text.disabled">
                  Nenhum membro encontrado nos setores selecionados
                </Typography>
              </Box>
            ) : (
              /* Participant list */
              <Box
                sx={{
                  border: "1.5px solid rgba(99,102,241,0.18)",
                  borderRadius: 2.5,
                  overflow: "hidden",
                }}
              >
                {/* Sticky header row */}
                <Box
                  sx={{
                    px: 2,
                    py: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    bgcolor: "rgba(99,102,241,0.04)",
                    borderBottom: "1px solid rgba(99,102,241,0.1)",
                  }}
                >
                  <Typography variant="caption" fontWeight={600} color="text.secondary">
                    {projectParticipants.filter((p) => p.included).length} de{" "}
                    {projectParticipants.length} participantes selecionados
                  </Typography>
                  <Box sx={{ display: "flex", gap: 1 }}>
                    <Typography
                      variant="caption"
                      fontWeight={600}
                      sx={{
                        color: "#6366f1",
                        cursor: "pointer",
                        "&:hover": { textDecoration: "underline" },
                      }}
                      onClick={() => toggleAllParticipants(true)}
                    >
                      Marcar todos
                    </Typography>
                    <Typography variant="caption" color="text.disabled">·</Typography>
                    <Typography
                      variant="caption"
                      fontWeight={600}
                      sx={{
                        color: "#6b7280",
                        cursor: "pointer",
                        "&:hover": { textDecoration: "underline" },
                      }}
                      onClick={() => toggleAllParticipants(false)}
                    >
                      Desmarcar todos
                    </Typography>
                  </Box>
                </Box>

                {/* Scrollable member list */}
                <Box sx={{ maxHeight: 320, overflowY: "auto" }}>
                  {projectParticipants.map((participant, index) => {
                    const rc = getRoleConfig(getPrimaryRole(participant.roles));
                    return (
                      <Box key={participant.userId}>
                        <Box
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            gap: 1.5,
                            px: 2,
                            py: 1.25,
                            transition: "background 0.15s ease, opacity 0.2s ease",
                            opacity: participant.included ? 1 : 0.45,
                            bgcolor: participant.included
                              ? "transparent"
                              : "rgba(0,0,0,0.015)",
                            "&:hover": {
                              bgcolor: participant.included
                                ? alpha(rc.color, 0.04)
                                : "rgba(0,0,0,0.02)",
                            },
                          }}
                        >
                          {/* Avatar */}
                          <Avatar
                            src={participant.avatarUrl ?? undefined}
                            alt={participant.userName}
                            sx={{
                              width: 36,
                              height: 36,
                              bgcolor: rc.color,
                              fontSize: "0.85rem",
                              fontWeight: 700,
                              border: `2px solid ${alpha(rc.color, 0.25)}`,
                              flexShrink: 0,
                            }}
                          >
                            {participant.userName.charAt(0).toUpperCase()}
                          </Avatar>

                          {/* Name + team */}
                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography
                              variant="body2"
                              fontWeight={600}
                              noWrap
                              sx={{ lineHeight: 1.3 }}
                            >
                              {participant.userName}
                            </Typography>
                            <Chip
                              label={participant.fromTeamName}
                              size="small"
                              icon={
                                participant.fromTeamName === "Individual"
                                  ? <Person sx={{ fontSize: "10px !important" }} />
                                  : <Groups sx={{ fontSize: "10px !important" }} />
                              }
                              sx={{
                                mt: 0.4,
                                height: 16,
                                fontSize: "0.6rem",
                                fontWeight: 600,
                                bgcolor: participant.fromTeamName === "Individual"
                                  ? "rgba(245,158,11,0.1)"
                                  : "rgba(99,102,241,0.08)",
                                color: participant.fromTeamName === "Individual"
                                  ? "#f59e0b"
                                  : "#6366f1",
                                "& .MuiChip-label": { px: 0.75 },
                                "& .MuiChip-icon": { ml: 0.5 },
                              }}
                            />
                          </Box>

                          {/* Role selector */}
                          <Tooltip
                            title={participant.included ? "Funções neste projeto" : "Ative para definir as funções"}
                            placement="top"
                          >
                            <span>
                              <Select
                                multiple
                                size="small"
                                value={participant.roles}
                                onChange={(e) => {
                                  const newRoles = e.target.value as string[];
                                  if (newRoles.length > 0) updateRoles(participant.userId, newRoles);
                                }}
                                disabled={!participant.included}
                                renderValue={(selected) => (
                                  <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.25, py: 0.25 }}>
                                    {(selected as string[]).map((val) => {
                                      const rc2 = roleOptions.find((r) => r.value === val) ?? roleOptions[3];
                                      return (
                                        <Chip
                                          key={val}
                                          label={rc2.label}
                                          size="small"
                                          sx={{
                                            height: 18,
                                            fontSize: "0.6rem",
                                            fontWeight: 600,
                                            bgcolor: alpha(rc2.color, 0.15),
                                            color: rc2.color,
                                            "& .MuiChip-label": { px: 0.75 },
                                          }}
                                        />
                                      );
                                    })}
                                  </Box>
                                )}
                                sx={{
                                  minWidth: 160,
                                  flexShrink: 0,
                                  "& .MuiOutlinedInput-notchedOutline": {
                                    borderColor: participant.included
                                      ? alpha(rc.color, 0.35)
                                      : "rgba(0,0,0,0.1)",
                                  },
                                  "&:hover .MuiOutlinedInput-notchedOutline": {
                                    borderColor: rc.color,
                                  },
                                  "& .MuiSelect-select": { py: "6px" },
                                }}
                              >
                                {roleOptions.map((opt) => (
                                  <MenuItem key={opt.value} value={opt.value}>
                                    <Checkbox
                                      checked={participant.roles.includes(opt.value)}
                                      size="small"
                                      sx={{ color: opt.color, "&.Mui-checked": { color: opt.color }, p: 0.5 }}
                                    />
                                    <Box
                                      sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: opt.color, flexShrink: 0, mr: 1 }}
                                    />
                                    <ListItemText primary={opt.label} primaryTypographyProps={{ fontSize: "0.8rem" }} />
                                  </MenuItem>
                                ))}
                              </Select>
                            </span>
                          </Tooltip>

                          {/* Include / exclude toggle */}
                          <Tooltip
                            title={
                              participant.included
                                ? "Clique para excluir do projeto"
                                : "Clique para incluir no projeto"
                            }
                            placement="top"
                          >
                            <Switch
                              checked={participant.included}
                              onChange={() => toggleParticipant(participant.userId)}
                              size="small"
                              sx={{
                                flexShrink: 0,
                                "& .MuiSwitch-switchBase.Mui-checked": {
                                  color: "#6366f1",
                                },
                                "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                                  bgcolor: "#6366f1",
                                },
                              }}
                            />
                          </Tooltip>
                        </Box>

                        {index < projectParticipants.length - 1 && (
                          <Divider sx={{ borderColor: "rgba(0,0,0,0.05)" }} />
                        )}
                      </Box>
                    );
                  })}
                </Box>
              </Box>
            )}

            {/* Individual user search — always visible, searches all users in the system */}
            {!teamsLoading && (
              <Box sx={{ mt: 1.5 }}>
                <Autocomplete
                  size="small"
                  options={userSearchOptions}
                  getOptionLabel={(opt) => opt.full_name || "Sem nome"}
                  inputValue={userSearchInput}
                  onInputChange={(_, value) => handleUserSearch(value)}
                  onChange={(_, value) => {
                    if (value) addIndividualUser(value as UserSearchResult);
                  }}
                  loading={userSearchLoading}
                  filterOptions={(x) => x}
                  isOptionEqualToValue={(opt, val) => opt.id === val.id}
                  noOptionsText={
                    userSearchInput.length < 2
                      ? "Digite pelo menos 2 caracteres..."
                      : "Nenhum usuário encontrado"
                  }
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      placeholder="Adicionar pessoa fora dos setores..."
                      InputProps={{
                        ...params.InputProps,
                        startAdornment: (
                          <>
                            <InputAdornment position="start">
                              <PersonAdd sx={{ color: "#6366f1", fontSize: 18 }} />
                            </InputAdornment>
                            {params.InputProps.startAdornment}
                          </>
                        ),
                        endAdornment: (
                          <>
                            {userSearchLoading && (
                              <CircularProgress size={16} sx={{ color: "#6366f1", mr: 1 }} />
                            )}
                            {params.InputProps.endAdornment}
                          </>
                        ),
                      }}
                      sx={{
                        "& .MuiOutlinedInput-root": {
                          borderRadius: 2,
                          fontSize: "0.875rem",
                          "& .MuiOutlinedInput-notchedOutline": {
                            borderColor: "rgba(99,102,241,0.25)",
                          },
                          "&:hover .MuiOutlinedInput-notchedOutline": {
                            borderColor: "rgba(99,102,241,0.5)",
                          },
                          "&.Mui-focused .MuiOutlinedInput-notchedOutline": {
                            borderColor: "#6366f1",
                          },
                        },
                      }}
                    />
                  )}
                  renderOption={(props, opt) => (
                    <Box
                      component="li"
                      {...props}
                      sx={{ display: "flex", alignItems: "center", gap: 1.5, px: 1.5, py: 0.75 }}
                    >
                      <Avatar
                        src={opt.avatar_url || undefined}
                        sx={{
                          width: 28,
                          height: 28,
                          fontSize: "0.75rem",
                          bgcolor: "#6366f1",
                          flexShrink: 0,
                        }}
                      >
                        {(opt.full_name || "?").charAt(0).toUpperCase()}
                      </Avatar>
                      <Typography variant="body2">{opt.full_name || "Sem nome"}</Typography>
                    </Box>
                  )}
                />
              </Box>
            )}

            <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
              Defina quais membros dos setores selecionados participarão deste projeto e qual será
              sua função — a mesma pessoa pode ter funções diferentes em cada projeto.
            </Typography>
          </Box>

          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
              gap: 2,
            }}
          >
            <TextField
              fullWidth
              type="date"
              label="Data de Início"
              value={formData.start_date}
              onChange={(e) => handleChange("start_date", e.target.value)}
              InputLabelProps={{ shrink: true }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <CalendarToday sx={{ color: "#6366f1", fontSize: 20 }} />
                  </InputAdornment>
                ),
              }}
            />

            <TextField
              fullWidth
              type="date"
              label="Data de Término"
              value={formData.end_date}
              onChange={(e) => handleChange("end_date", e.target.value)}
              InputLabelProps={{ shrink: true }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <CalendarToday sx={{ color: "#6366f1", fontSize: 20 }} />
                  </InputAdornment>
                ),
              }}
              inputProps={{
                min: formData.start_date,
              }}
            />
          </Box>

          <Box
            sx={{
              display: "flex",
              gap: 2,
              justifyContent: "flex-end",
              pt: 2,
              borderTop: "2px solid",
              borderColor: "rgba(99, 102, 241, 0.1)",
            }}
          >
            <Button
              variant="outlined"
              onClick={onClose}
              disabled={loading}
              sx={{
                px: 4,
                py: 1.5,
                borderRadius: 3,
                borderWidth: 2,
                borderColor: "rgba(99, 102, 241, 0.3)",
                color: "#6366f1",
                fontWeight: 600,
                "&:hover": {
                  borderWidth: 2,
                  borderColor: "#6366f1",
                  backgroundColor: "rgba(99, 102, 241, 0.05)",
                },
              }}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="contained"
              disabled={loading}
              startIcon={
                loading ? (
                  <CircularProgress size={20} color="inherit" />
                ) : (
                  <Assignment />
                )
              }
              sx={{
                px: 4,
                py: 1.5,
                borderRadius: 3,
                fontSize: "1rem",
              }}
            >
              {loading ? "Criando..." : "Criar Projeto"}
            </Button>
          </Box>
        </Stack>
      </form>
    </Modal>
  );
}
