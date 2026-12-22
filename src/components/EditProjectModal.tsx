import { useState, useEffect, useRef, useMemo } from "react";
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
  Save,
  Groups,
  Insights,
  PersonAdd,
  Person,
} from "@mui/icons-material";
import { OnHoldReasonField } from "@/components/ui";
import toast from "react-hot-toast";
import Modal from "./Modal";
import { supabase } from "@/lib/supabase";
import {
  notifyProjectOnHold,
  notifyProjectReactivated,
} from "@/services/humandService";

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

interface DisplayParticipant {
  userId: string;
  userName: string;
  avatarUrl: string | null;
  roles: string[];
  included: boolean;
  fromTeamName: string;
}

interface UserSearchResult {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
}

interface EditProjectModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
  project: {
    id: string;
    name: string;
    description: string;
    status: string;
    start_date: string;
    end_date: string;
    strategic_planning?: boolean | null;
    on_hold_reason?: string | null;
  };
}

const statusOptions = [
  { value: "active", label: "Ativo", color: "#10b981" },
  { value: "on-hold", label: "Em Espera", color: "#f59e0b" },
  { value: "completed", label: "Concluído", color: "#6366f1" },
  { value: "archived", label: "Arquivado", color: "#6b7280" },
];

const roleOptions = [
  { value: "responsavel",   label: "Responsável",   color: "#f59e0b" },
  { value: "product_owner", label: "Product Owner", color: "#6366f1" },
  { value: "scrum_master",  label: "Scrum Master",  color: "#8b5cf6" },
  { value: "developer",     label: "Developer",     color: "#10b981" },
  { value: "stakeholder",   label: "Stakeholder",   color: "#6b7280" },
];

const ROLE_PRIORITY = ["responsavel", "product_owner", "scrum_master", "developer", "stakeholder", "member"];

const getPrimaryRole = (roles: string[]): string => {
  for (const r of ROLE_PRIORITY) {
    if (roles.includes(r)) return r;
  }
  return roles[0] ?? "developer";
};

export default function EditProjectModal({
  open,
  onClose,
  onSuccess,
  project,
}: EditProjectModalProps) {
  const [loading, setLoading] = useState(false);
  const [teams, setTeams] = useState<Team[]>([]);
  const [teamsLoading, setTeamsLoading] = useState(false);
  const [selectedTeams, setSelectedTeams] = useState<string[]>([]);
  const [initialTeams, setInitialTeams] = useState<string[]>([]);
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    status: "active",
    start_date: "",
    end_date: "",
    strategic_planning: null as boolean | null,
    on_hold_reason: "",
  });

  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // All team member rows — loaded eagerly once on open
  const [allTeamMembers, setAllTeamMembers] = useState<TeamMemberRow[]>([]);
  // userId → roles from the existing project_members rows
  const [existingMembersMap, setExistingMembersMap] = useState<Map<string, string[]>>(new Map());
  // Extra participants who are in project_members but NOT in any selected team
  const [extraParticipants, setExtraParticipants] = useState<TeamMemberRow[]>([]);
  // Per-user overrides set during this edit session
  const [participantOverrides, setParticipantOverrides] = useState<
    Record<string, { roles?: string[]; included?: boolean }>
  >({});
  // Individual user search state
  const [userSearchInput, setUserSearchInput] = useState("");
  const [userSearchOptions, setUserSearchOptions] = useState<UserSearchResult[]>([]);
  const [userSearchLoading, setUserSearchLoading] = useState(false);

  useEffect(() => {
    if (open && project) {
      setFormData({
        name: project.name || "",
        description: project.description || "",
        status: project.status || "active",
        start_date: project.start_date || "",
        end_date: project.end_date || "",
        strategic_planning: project.strategic_planning ?? false,
        on_hold_reason: project.on_hold_reason || "",
      });
      setParticipantOverrides({});
      setExtraParticipants([]);
      setUserSearchInput("");
      setUserSearchOptions([]);
      fetchAll();
    }
  }, [open, project]);

  const fetchAll = async () => {
    setTeamsLoading(true);
    try {
      // ── 1. All teams ──
      const { data: allTeams, error: teamsError } = await supabase
        .from("teams")
        .select("id, name")
        .order("name");
      if (teamsError) throw teamsError;
      const resolvedTeams: Team[] = allTeams || [];
      setTeams(resolvedTeams);

      // ── 2. Current project teams ──
      const { data: ptData } = await supabase
        .from("project_teams")
        .select("team_id")
        .eq("project_id", project.id);
      const currentTeamIds = (ptData || []).map((r: any) => r.team_id);
      setSelectedTeams(currentTeamIds);
      setInitialTeams(currentTeamIds);

      // ── 3. Eagerly load all team member rows + profiles ──
      const teamIds = resolvedTeams.map((t) => t.id);
      let memberRows: any[] = [];
      if (teamIds.length > 0) {
        const { data: mRows, error: mErr } = await supabase
          .from("team_members")
          .select("team_id, user_id, role")
          .in("team_id", teamIds);
        if (mErr) throw mErr;
        memberRows = mRows || [];
      }

      const uniqueUserIds = [...new Set(memberRows.map((r: any) => r.user_id))];
      const profileMap = new Map<string, any>();
      if (uniqueUserIds.length > 0) {
        const { data: profileRows, error: pErr } = await supabase
          .from("profiles")
          .select("id, full_name, avatar_url")
          .in("id", uniqueUserIds);
        if (pErr) throw pErr;
        (profileRows || []).forEach((p: any) => profileMap.set(p.id, p));
      }

      const resolvedTeamMembers: TeamMemberRow[] = memberRows.map((r: any) => {
        const p = profileMap.get(r.user_id) ?? {};
        return {
          teamId: r.team_id,
          userId: r.user_id,
          role: r.role ?? "developer",
          fullName: p.full_name ?? "Sem nome",
          avatarUrl: p.avatar_url ?? null,
        };
      });
      setAllTeamMembers(resolvedTeamMembers);

      // ── 4. Load existing project_members ──
      const { data: pmData } = await supabase
        .from("project_members")
        .select("user_id, role")
        .eq("project_id", project.id);

      const pmRows = pmData || [];
      const pmMap = new Map<string, string[]>(pmRows.map((r: any) => [r.user_id, (r.role || "developer").split(",").filter(Boolean)]));
      setExistingMembersMap(pmMap);

      // ── 5. Build extraParticipants: project_members NOT in any team ──
      const teamMemberUserIds = new Set(resolvedTeamMembers.map((r) => r.userId));
      const extraUserIds = [...pmMap.keys()].filter((uid) => !teamMemberUserIds.has(uid));
      if (extraUserIds.length > 0) {
        const { data: extraProfiles } = await supabase
          .from("profiles")
          .select("id, full_name, avatar_url")
          .in("id", extraUserIds);
        const extras: TeamMemberRow[] = (extraProfiles || []).map((p: any) => ({
          teamId: "",
          userId: p.id,
          role: (pmMap.get(p.id) ?? ["developer"])[0],
          fullName: p.full_name ?? "Sem nome",
          avatarUrl: p.avatar_url ?? null,
        }));
        setExtraParticipants(extras);
      }
    } catch (error) {
      console.error("Error loading edit modal data:", error);
      toast.error("Erro ao carregar dados do projeto");
    } finally {
      setTeamsLoading(false);
    }
  };

  // ── Synchronous derivation — no async, no race conditions ──
  const displayParticipants = useMemo<DisplayParticipant[]>(() => {
    const teamSet = new Set(selectedTeams);
    const teamNameMap = new Map(teams.map((t) => [t.id, t.name]));
    const seen = new Set<string>();
    const items: DisplayParticipant[] = [];

    const push = (userId: string, userName: string, avatarUrl: string | null, defaultRole: string, fromTeamName: string) => {
      if (seen.has(userId)) return;
      seen.add(userId);
      const ov = participantOverrides[userId] ?? {};
      const wasInProject = existingMembersMap.has(userId);
      items.push({
        userId,
        userName,
        avatarUrl,
        roles: ov.roles ?? (wasInProject ? existingMembersMap.get(userId)! : [defaultRole]),
        included: ov.included ?? wasInProject,
        fromTeamName,
      });
    };

    // Team members from selected teams
    allTeamMembers
      .filter((tm) => teamSet.has(tm.teamId))
      .forEach((tm) =>
        push(tm.userId, tm.fullName, tm.avatarUrl, tm.role, teamNameMap.get(tm.teamId) ?? "Time")
      );

    // Extra participants (in project_members but not in any team)
    extraParticipants.forEach((ep) =>
      push(ep.userId, ep.fullName, ep.avatarUrl, ep.role, "Externo")
    );

    return items.sort((a, b) => {
      const pa = ROLE_PRIORITY.indexOf(getPrimaryRole(a.roles));
      const pb = ROLE_PRIORITY.indexOf(getPrimaryRole(b.roles));
      const sa = pa === -1 ? 99 : pa;
      const sb = pb === -1 ? 99 : pb;
      if (sa !== sb) return sa - sb;
      return a.userName.localeCompare(b.userName);
    });
  }, [selectedTeams, allTeamMembers, teams, participantOverrides, existingMembersMap, extraParticipants]);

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
      const alreadyListed = new Set(displayParticipants.map((p) => p.userId));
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

  const toggleParticipant = (userId: string) => {
    setParticipantOverrides((prev) => {
      const cur = prev[userId] ?? {};
      return { ...prev, [userId]: { ...cur, included: !(cur.included ?? existingMembersMap.has(userId)) } };
    });
  };

  const updateRoles = (userId: string, newRoles: string[]) => {
    if (newRoles.length === 0) return;
    setParticipantOverrides((prev) => {
      const next = { ...prev };
      if (newRoles.includes("responsavel")) {
        displayParticipants.forEach((p) => {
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

  const toggleAll = (included: boolean) => {
    const updates: Record<string, { roles?: string[]; included: boolean }> = {};
    displayParticipants.forEach((p) => {
      updates[p.userId] = { ...(participantOverrides[p.userId] ?? {}), included };
    });
    setParticipantOverrides((prev) => ({ ...prev, ...updates }));
  };

  const getRoleConfig = (role: string) =>
    roleOptions.find((r) => r.value === role) ?? roleOptions[3];

  const includedCount = displayParticipants.filter((p) => p.included).length;

  const handleChange = (field: string, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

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

    if (formData.status === "on-hold" && !formData.on_hold_reason.trim()) {
      toast.error("Informe o motivo para colocar o projeto em espera");
      return;
    }

    setLoading(true);
    const previousStatus = project.status;

    try {
      // 1. Update project fields
      const { error } = await supabase
        .from("projects")
        .update({
          name: formData.name,
          description: formData.description,
          status: formData.status,
          start_date: formData.start_date || null,
          end_date: formData.end_date || null,
          strategic_planning: formData.strategic_planning,
          on_hold_reason:
            formData.status === "on-hold"
              ? formData.on_hold_reason.trim()
              : null,
        })
        .eq("id", project.id);

      if (error) throw error;

      // 2. Handle team changes
      const teamsToAdd = selectedTeams.filter((id) => !initialTeams.includes(id));
      const teamsToRemove = initialTeams.filter((id) => !selectedTeams.includes(id));

      if (teamsToRemove.length > 0) {
        await supabase
          .from("project_teams")
          .delete()
          .eq("project_id", project.id)
          .in("team_id", teamsToRemove);
      }

      if (teamsToAdd.length > 0) {
        await supabase
          .from("project_teams")
          .insert(teamsToAdd.map((teamId) => ({ project_id: project.id, team_id: teamId })));
      }

      // 3. Replace project_members with current participant selection
      await supabase.from("project_members").delete().eq("project_id", project.id);

      const includedParticipants = displayParticipants.filter((p) => p.included);
      if (includedParticipants.length > 0) {
        await supabase.from("project_members").insert(
          includedParticipants.map((p) => ({
            project_id: project.id,
            user_id: p.userId,
            role: p.roles.join(","),
          }))
        );
      }

      // 4. Ada notifications
      if (previousStatus !== "on-hold" && formData.status === "on-hold") {
        notifyProjectOnHold({
          projectId: project.id,
          projectName: formData.name,
          reason: formData.on_hold_reason.trim(),
        });
      } else if (previousStatus === "on-hold" && formData.status === "active") {
        notifyProjectReactivated({
          projectId: project.id,
          projectName: formData.name,
        });
      }

      toast.success("Projeto Atualizado com sucesso!");
      onSuccess();
      onClose();
    } catch (error) {
      console.error("Error updating project:", error);
      toast.error("Erro ao atualizar projeto");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Editar Projeto" maxWidth="md">
      <form onSubmit={handleSubmit}>
        <Stack spacing={3}>
          {/* Project Name */}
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

          {/* Description */}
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
                {
                  value: true,
                  label: "Sim",
                  color: "#10b981",
                  bg: "rgba(16,185,129,0.08)",
                  bgActive: "rgba(16,185,129,0.15)",
                  border: "rgba(16,185,129,0.3)",
                  borderActive: "#10b981",
                },
                {
                  value: false,
                  label: "Não",
                  color: "#6b7280",
                  bg: "rgba(107,114,128,0.06)",
                  bgActive: "rgba(107,114,128,0.12)",
                  border: "rgba(107,114,128,0.2)",
                  borderActive: "#6b7280",
                },
              ].map((opt) => {
                const isSelected = formData.strategic_planning === opt.value;
                return (
                  <Box
                    key={String(opt.value)}
                    onClick={() =>
                      setFormData((prev) => ({ ...prev, strategic_planning: opt.value }))
                    }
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
                        width: 8,
                        height: 8,
                        borderRadius: "50%",
                        bgcolor: isSelected ? opt.color : "transparent",
                        border: "2px solid",
                        borderColor: isSelected ? opt.color : opt.border,
                        transition: "all 0.18s ease",
                      }}
                    />
                    <Typography
                      variant="body2"
                      sx={{ fontWeight: isSelected ? 700 : 500, color: isSelected ? opt.color : "text.secondary" }}
                    >
                      {opt.label}
                    </Typography>
                  </Box>
                );
              })}
            </Box>
          </Box>

          {/* Status */}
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
                      sx={{ width: 12, height: 12, borderRadius: "50%", backgroundColor: option.color }}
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

          {/* Setores Responsáveis */}
          <Box>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1 }}>
              <Groups sx={{ color: "#6366f1", fontSize: 20 }} />
              <Typography variant="body2" fontWeight={600} color="text.secondary">
                Setores Responsáveis
              </Typography>
            </Box>
            <FormControl fullWidth>
              <InputLabel id="teams-select-label" sx={{ "&.Mui-focused": { color: "#6366f1" } }}>
                Selecione os setores
              </InputLabel>
              <Select
                labelId="teams-select-label"
                multiple
                value={selectedTeams}
                onChange={(e) => setSelectedTeams(e.target.value as string[])}
                input={<OutlinedInput label="Selecione os setores" />}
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
                          onDelete={() => setSelectedTeams((prev) => prev.filter((id) => id !== value))}
                          onMouseDown={(e) => e.stopPropagation()}
                          sx={{
                            bgcolor: "rgba(99, 102, 241, 0.1)",
                            color: "#6366f1",
                            fontWeight: 600,
                            "& .MuiChip-deleteIcon": {
                              color: "#6366f1",
                              "&:hover": { color: "#4f46e5" },
                            },
                          }}
                        />
                      );
                    })}
                  </Box>
                )}
                MenuProps={{ PaperProps: { sx: { maxHeight: 300 } } }}
                sx={{
                  borderRadius: 2,
                  "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: "#6366f1" },
                  "&.Mui-focused .MuiOutlinedInput-notchedOutline": { borderColor: "#6366f1" },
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
                        sx={{ color: "#6366f1", "&.Mui-checked": { color: "#6366f1" } }}
                      />
                      <ListItemText primary={team.name} />
                    </MenuItem>
                  ))
                )}
              </Select>
            </FormControl>
          </Box>

          {/* ── Equipe do Projeto ── */}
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
                  bgcolor: "rgba(107,114,128,0.1)",
                  color: "#6b7280",
                }}
              />
            </Box>

            {teamsLoading ? (
              <Box
                sx={{
                  border: "1.5px solid rgba(99,102,241,0.15)",
                  borderRadius: 2.5,
                  overflow: "hidden",
                }}
              >
                {[0, 1, 2].map((i) => (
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
                    <Box sx={{ width: 36, height: 36, borderRadius: "50%", bgcolor: "rgba(99,102,241,0.08)", flexShrink: 0 }} />
                    <Box sx={{ flex: 1 }}>
                      <Box sx={{ height: 12, width: "40%", borderRadius: 1, bgcolor: "rgba(0,0,0,0.07)", mb: 0.75 }} />
                      <Box sx={{ height: 10, width: "25%", borderRadius: 1, bgcolor: "rgba(0,0,0,0.05)" }} />
                    </Box>
                    <Box sx={{ width: 130, height: 32, borderRadius: 1, bgcolor: "rgba(0,0,0,0.05)" }} />
                    <Box sx={{ width: 40, height: 22, borderRadius: 10, bgcolor: "rgba(0,0,0,0.05)" }} />
                  </Box>
                ))}
              </Box>
            ) : displayParticipants.length === 0 ? (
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
                  Os membros aparecerão aqui para configurar a participação
                </Typography>
              </Box>
            ) : (
              <Box
                sx={{
                  border: "1.5px solid rgba(99,102,241,0.18)",
                  borderRadius: 2.5,
                  overflow: "hidden",
                }}
              >
                {/* Header */}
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
                    {includedCount} de {displayParticipants.length} participantes selecionados
                  </Typography>
                  <Box sx={{ display: "flex", gap: 1 }}>
                    {["Marcar todos", "Desmarcar todos"].map((label, i) => (
                      <Typography
                        key={label}
                        variant="caption"
                        fontWeight={600}
                        onClick={() => toggleAll(i === 0)}
                        sx={{
                          color: i === 0 ? "#6366f1" : "#6b7280",
                          cursor: "pointer",
                          "&:hover": { textDecoration: "underline" },
                        }}
                      >
                        {label}
                        {i === 0 && (
                          <Typography component="span" variant="caption" color="text.disabled" sx={{ mx: 0.5 }}>
                            ·
                          </Typography>
                        )}
                      </Typography>
                    ))}
                  </Box>
                </Box>

                {/* Member rows */}
                <Box sx={{ maxHeight: 300, overflowY: "auto" }}>
                  {displayParticipants.map((participant, index) => {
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
                            transition: "background 0.15s, opacity 0.2s",
                            opacity: participant.included ? 1 : 0.45,
                            "&:hover": {
                              bgcolor: participant.included
                                ? alpha(rc.color, 0.04)
                                : "rgba(0,0,0,0.02)",
                            },
                          }}
                        >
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

                          <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography variant="body2" fontWeight={600} noWrap sx={{ lineHeight: 1.3 }}>
                              {participant.userName}
                            </Typography>
                            <Chip
                              label={participant.fromTeamName}
                              size="small"
                              icon={
                                participant.fromTeamName === "Individual" || participant.fromTeamName === "Externo"
                                  ? <Person sx={{ fontSize: "10px !important" }} />
                                  : <Groups sx={{ fontSize: "10px !important" }} />
                              }
                              sx={{
                                mt: 0.4,
                                height: 16,
                                fontSize: "0.6rem",
                                fontWeight: 600,
                                bgcolor:
                                  participant.fromTeamName === "Individual" || participant.fromTeamName === "Externo"
                                    ? "rgba(245,158,11,0.1)"
                                    : "rgba(99,102,241,0.08)",
                                color:
                                  participant.fromTeamName === "Individual" || participant.fromTeamName === "Externo"
                                    ? "#f59e0b"
                                    : "#6366f1",
                                "& .MuiChip-label": { px: 0.75 },
                                "& .MuiChip-icon": { ml: 0.5 },
                              }}
                            />
                          </Box>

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

                          <Tooltip
                            title={participant.included ? "Excluir do projeto" : "Incluir no projeto"}
                            placement="top"
                          >
                            <Switch
                              checked={participant.included}
                              onChange={() => toggleParticipant(participant.userId)}
                              size="small"
                              sx={{
                                flexShrink: 0,
                                "& .MuiSwitch-switchBase.Mui-checked": { color: "#6366f1" },
                                "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": { bgcolor: "#6366f1" },
                              }}
                            />
                          </Tooltip>
                        </Box>

                        {index < displayParticipants.length - 1 && (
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
              Escolha quais membros participarão deste projeto e sua função — independente do papel no setor.
            </Typography>
          </Box>

          {/* Dates */}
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
              inputProps={{ min: formData.start_date }}
            />
          </Box>

          {/* Actions */}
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
                loading ? <CircularProgress size={20} color="inherit" /> : <Save />
              }
              sx={{ px: 4, py: 1.5, borderRadius: 3, fontSize: "1rem" }}
            >
              {loading ? "Salvando..." : "Salvar Alterações"}
            </Button>
          </Box>
        </Stack>
      </form>
    </Modal>
  );
}
