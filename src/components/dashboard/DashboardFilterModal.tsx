import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  Box,
  Typography,
  IconButton,
  Avatar,
  Button,
  CircularProgress,
  Autocomplete,
  TextField,
  Popper,
} from "@mui/material";
import {
  Close,
  Search,
  TuneRounded,
  Groups,
  Person,
  Insights,
  FolderOpen,
  Check,
} from "@mui/icons-material";
import { useTheme as useMUITheme } from "@mui/material/styles";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import type { StrategicValue } from "./StrategicFilter";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface DashboardFilters {
  projectName: string;
  status: string[];
  strategic: StrategicValue;
  teamIds: string[];
  responsavelId: string;
  participanteId: string;
}

export const initialDashboardFilters: DashboardFilters = {
  projectName: "",
  status: [],
  strategic: "all",
  teamIds: [],
  responsavelId: "",
  participanteId: "",
};

export function countActiveFilters(f: DashboardFilters): number {
  return [
    f.projectName !== "",
    f.status.length > 0,
    f.strategic !== "all",
    f.teamIds.length > 0,
    f.responsavelId !== "",
    f.participanteId !== "",
  ].filter(Boolean).length;
}

// ─── Constants ───────────────────────────────────────────────────────────────

const STATUS_OPTIONS = [
  { value: "active",    label: "Ativo",      color: "#10b981" },
  { value: "on-hold",   label: "Em Espera",  color: "#f59e0b" },
  { value: "completed", label: "Concluído",  color: "#6366f1" },
  { value: "archived",  label: "Arquivado",  color: "#6b7280" },
];

const STRATEGIC_OPTIONS: { value: StrategicValue; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "yes", label: "Sim"   },
  { value: "no",  label: "Não"   },
];

interface Team        { id: string; name: string; }
interface UserProfile { id: string; full_name: string; avatar_url: string | null; }

interface Props {
  open: boolean;
  onClose: () => void;
  value: DashboardFilters;
  onApply: (filters: DashboardFilters) => void;
}

// ─── Component ───────────────────────────────────────────────────────────────

export default function DashboardFilterModal({ open, onClose, value, onApply }: Props) {
  const muiTheme = useMUITheme();
  const isDark = muiTheme.palette.mode === "dark";
  const { user, isAdmin } = useAuth();

  const [draft, setDraft] = useState<DashboardFilters>(value);
  const [teams, setTeams] = useState<Team[]>([]);
  const [projectNames, setProjectNames] = useState<string[]>([]);
  const [responsaveis, setResponsaveis] = useState<UserProfile[]>([]);
  const [participantes, setParticipantes] = useState<UserProfile[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(value);
      fetchOptions();
    }
  }, [open]);

  const fetchOptions = async () => {
    if (!user?.id) return;
    setLoadingOptions(true);
    try {
      // ── Teams: admin sees all, regular user sees only their own ──────────────
      if (isAdmin) {
        const { data } = await supabase
          .from("teams")
          .select("id, name")
          .order("name");
        setTeams((data || []) as Team[]);
      } else {
        const { data: tmData } = await supabase
          .from("team_members")
          .select("teams(id, name)")
          .eq("user_id", user.id);
        const parsed: Team[] = (tmData || [])
          .map((r: any) => r.teams)
          .filter(Boolean)
          .sort((a: Team, b: Team) => a.name.localeCompare(b.name));
        setTeams(parsed);
      }

      // ── Project names for autocomplete ────────────────────────────────────
      const { data: projectRows } = await supabase
        .from("projects")
        .select("name")
        .order("name");
      const names = [...new Set((projectRows || []).map((p: any) => p.name as string).filter(Boolean))];
      setProjectNames(names);

      // ── All responsáveis across projects ──────────────────────────────────
      const { data: respRows } = await supabase
        .from("project_members")
        .select("user_id")
        .eq("role", "responsavel");
      const respIds = [...new Set((respRows || []).map((r: any) => r.user_id))];
      if (respIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, full_name, avatar_url")
          .in("id", respIds)
          .order("full_name");
        setResponsaveis((profiles || []).filter((p: any) => p.full_name) as UserProfile[]);
      } else {
        setResponsaveis([]);
      }

      // ── All project participants ───────────────────────────────────────────
      const { data: partRows } = await supabase
        .from("project_members")
        .select("user_id");
      const partIds = [...new Set((partRows || []).map((r: any) => r.user_id))];
      if (partIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, full_name, avatar_url")
          .in("id", partIds)
          .order("full_name");
        setParticipantes((profiles || []).filter((p: any) => p.full_name) as UserProfile[]);
      } else {
        setParticipantes([]);
      }
    } finally {
      setLoadingOptions(false);
    }
  };

  const toggleStatus = (s: string) =>
    setDraft((prev) => ({
      ...prev,
      status: prev.status.includes(s)
        ? prev.status.filter((x) => x !== s)
        : [...prev.status, s],
    }));

  const toggleTeam = (id: string) =>
    setDraft((prev) => ({
      ...prev,
      teamIds: prev.teamIds.includes(id)
        ? prev.teamIds.filter((x) => x !== id)
        : [...prev.teamIds, id],
    }));

  const draftCount = countActiveFilters(draft);
  const handleClear = () => setDraft(initialDashboardFilters);
  const handleApply = () => { onApply(draft); onClose(); };

  // ── Design tokens ──────────────────────────────────────────────────────────
  const bg    = isDark ? "#0f172a" : "#ffffff";
  const surf  = isDark ? "rgba(255,255,255,0.04)" : "rgba(0,0,0,0.02)";
  const divC  = isDark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)";
  const hov   = isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.04)";
  const ACCENT = "#6366f1";

  // ── Section label ──────────────────────────────────────────────────────────
  const SectionLabel = ({
    icon: Icon,
    label,
    color = ACCENT,
  }: {
    icon: React.ComponentType<any>;
    label: string;
    color?: string;
  }) => (
    <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, mb: 1.5 }}>
      <Box
        sx={{
          width: 24, height: 24, borderRadius: 1,
          bgcolor: `${color}18`,
          display: "flex", alignItems: "center", justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Icon sx={{ fontSize: 14, color }} />
      </Box>
      <Typography
        variant="caption"
        sx={{
          fontWeight: 700, color: "text.secondary",
          textTransform: "uppercase", letterSpacing: "0.08em", fontSize: "0.67rem",
        }}
      >
        {label}
      </Typography>
    </Box>
  );

  // ── Avatar select row ──────────────────────────────────────────────────────
  const AvatarSelectRow = ({
    users,
    selectedId,
    onSelect,
    color = "#d97706",
  }: {
    users: UserProfile[];
    selectedId: string;
    onSelect: (id: string) => void;
    color?: string;
  }) => {
    if (users.length === 0)
      return (
        <Typography variant="caption" color="text.disabled" sx={{ fontStyle: "italic" }}>
          Nenhum encontrado
        </Typography>
      );
    return (
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
        {/* "Todos" pill */}
        <Box
          onClick={() => onSelect("")}
          sx={{
            display: "flex", alignItems: "center", gap: 0.75,
            px: 1.25, py: 0.6, borderRadius: 99, cursor: "pointer",
            border: "1.5px solid",
            borderColor: selectedId === "" ? ACCENT : divC,
            bgcolor: selectedId === "" ? `${ACCENT}12` : "transparent",
            transition: "all 0.15s ease",
            "&:hover": { bgcolor: selectedId === "" ? `${ACCENT}18` : hov },
          }}
        >
          <Typography
            variant="caption"
            sx={{
              fontWeight: selectedId === "" ? 600 : 400,
              color: selectedId === "" ? ACCENT : "text.secondary",
              lineHeight: 1,
            }}
          >
            Todos
          </Typography>
        </Box>

        {users.map((u) => {
          const isSelected = selectedId === u.id;
          const initials = u.full_name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase();
          return (
            <Box
              key={u.id}
              onClick={() => onSelect(isSelected ? "" : u.id)}
              sx={{
                display: "flex", alignItems: "center", gap: 0.75,
                px: 1.25, py: 0.5, borderRadius: 99, cursor: "pointer",
                border: "1.5px solid",
                borderColor: isSelected ? color : divC,
                bgcolor: isSelected ? `${color}12` : "transparent",
                transition: "all 0.15s ease",
                "&:hover": { bgcolor: isSelected ? `${color}18` : hov },
              }}
            >
              <Avatar
                src={u.avatar_url ?? undefined}
                sx={{
                  width: 20, height: 20, fontSize: "0.6rem",
                  bgcolor: color,
                  border: isSelected ? `1.5px solid ${color}` : "1.5px solid transparent",
                }}
              >
                {initials}
              </Avatar>
              <Typography
                variant="caption"
                sx={{
                  fontWeight: isSelected ? 600 : 400,
                  color: isSelected ? color : "text.secondary",
                  lineHeight: 1, whiteSpace: "nowrap",
                }}
              >
                {u.full_name.split(" ")[0]}
              </Typography>
              {isSelected && <Check sx={{ fontSize: 11, color, flexShrink: 0 }} />}
            </Box>
          );
        })}
      </Box>
    );
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="xs"
      fullWidth
      PaperProps={{
        sx: {
          bgcolor: bg,
          backgroundImage: "none",
          borderRadius: 3,
          border: "1px solid",
          borderColor: divC,
          boxShadow: isDark
            ? "0 25px 50px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.05)"
            : "0 25px 50px rgba(0,0,0,0.12)",
          overflow: "hidden",
        },
      }}
      BackdropProps={{
        sx: { backdropFilter: "blur(4px)", bgcolor: "rgba(0,0,0,0.3)" },
      }}
    >
      {/* ── Header ── */}
      <Box
        sx={{
          px: 2.5, pt: 2.5, pb: 2,
          background: isDark
            ? "linear-gradient(135deg, rgba(99,102,241,0.12) 0%, rgba(139,92,246,0.08) 100%)"
            : "linear-gradient(135deg, rgba(99,102,241,0.06) 0%, rgba(139,92,246,0.04) 100%)",
          borderBottom: "1px solid",
          borderColor: divC,
          display: "flex", alignItems: "center", justifyContent: "space-between",
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
          <Box
            sx={{
              width: 34, height: 34, borderRadius: 2,
              background: "linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)",
              display: "flex", alignItems: "center", justifyContent: "center",
              boxShadow: "0 4px 12px rgba(99,102,241,0.35)",
            }}
          >
            <TuneRounded sx={{ color: "white", fontSize: 18 }} />
          </Box>
          <Box>
            <Typography variant="subtitle1" fontWeight={700} sx={{ lineHeight: 1.2 }}>
              Filtros do Dashboard
            </Typography>
            {draftCount > 0 && (
              <Typography variant="caption" sx={{ color: ACCENT, fontWeight: 600 }}>
                {draftCount} filtro{draftCount > 1 ? "s" : ""} ativo{draftCount > 1 ? "s" : ""}
              </Typography>
            )}
          </Box>
        </Box>
        <IconButton onClick={onClose} size="small" sx={{ color: "text.secondary", "&:hover": { bgcolor: hov } }}>
          <Close fontSize="small" />
        </IconButton>
      </Box>

      {/* ── Body ── */}
      <DialogContent sx={{ px: 2.5, py: 2.5, display: "flex", flexDirection: "column", gap: 2.5 }}>
        {loadingOptions && (
          <Box sx={{ display: "flex", justifyContent: "center", py: 2 }}>
            <CircularProgress size={24} sx={{ color: ACCENT }} />
          </Box>
        )}

        {/* Nome do Projeto — Autocomplete */}
        <Box>
          <SectionLabel icon={FolderOpen} label="Nome do Projeto" color="#6366f1" />
          <Autocomplete
            freeSolo
            options={projectNames}
            value={draft.projectName}
            onInputChange={(_e, val) => setDraft((prev) => ({ ...prev, projectName: val }))}
            onChange={(_e, val) => setDraft((prev) => ({ ...prev, projectName: val ?? "" }))}
            PopperComponent={(props) => (
              <Popper
                {...props}
                modifiers={[{ name: "offset", options: { offset: [0, 4] } }]}
                sx={{
                  "& .MuiPaper-root": {
                    bgcolor: isDark ? "#1e293b" : "#fff",
                    border: "1px solid",
                    borderColor: divC,
                    borderRadius: 2,
                    boxShadow: isDark
                      ? "0 8px 24px rgba(0,0,0,0.5)"
                      : "0 8px 24px rgba(0,0,0,0.1)",
                  },
                  "& .MuiAutocomplete-option": {
                    fontSize: "0.875rem",
                    px: 2,
                    py: 1,
                    "&:hover, &[aria-selected='true']": {
                      bgcolor: isDark ? "rgba(99,102,241,0.12)" : "rgba(99,102,241,0.06)",
                    },
                  },
                }}
              />
            )}
            renderInput={(params) => (
              <TextField
                {...params}
                size="small"
                placeholder="Buscar por nome..."
                InputProps={{
                  ...params.InputProps,
                  startAdornment: (
                    <Box sx={{ display: "flex", alignItems: "center", pl: 0.5, pr: 0.5 }}>
                      <Search sx={{ fontSize: 16, color: "text.disabled" }} />
                    </Box>
                  ),
                }}
                sx={{
                  "& .MuiOutlinedInput-root": {
                    borderRadius: 2,
                    fontSize: "0.875rem",
                    bgcolor: surf,
                    "& fieldset": { borderColor: divC },
                    "&:hover fieldset": { borderColor: ACCENT },
                    "&.Mui-focused fieldset": { borderColor: ACCENT },
                  },
                }}
              />
            )}
            renderOption={(props, option) => (
              <Box
                component="li"
                {...props}
                sx={{ display: "flex", alignItems: "center", gap: 1 }}
              >
                <FolderOpen sx={{ fontSize: 15, color: ACCENT, flexShrink: 0 }} />
                <Typography variant="body2" sx={{ lineHeight: 1 }}>{option}</Typography>
              </Box>
            )}
            noOptionsText={
              <Typography variant="caption" color="text.disabled">
                Nenhum projeto encontrado
              </Typography>
            }
          />
        </Box>

        <Box sx={{ height: "1px", bgcolor: divC }} />

        {/* Status */}
        <Box>
          <SectionLabel icon={Insights} label="Status" color="#6366f1" />
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
            {STATUS_OPTIONS.map((opt) => {
              const isSelected = draft.status.includes(opt.value);
              return (
                <Box
                  key={opt.value}
                  onClick={() => toggleStatus(opt.value)}
                  sx={{
                    display: "inline-flex", alignItems: "center", gap: 0.6,
                    px: 1.5, py: 0.6, borderRadius: 99, cursor: "pointer",
                    border: "1.5px solid",
                    borderColor: isSelected ? opt.color : divC,
                    bgcolor: isSelected ? `${opt.color}14` : "transparent",
                    transition: "all 0.15s ease",
                    "&:hover": { bgcolor: isSelected ? `${opt.color}20` : hov },
                  }}
                >
                  <Box sx={{ width: 7, height: 7, borderRadius: "50%", bgcolor: isSelected ? opt.color : "text.disabled", flexShrink: 0, transition: "background 0.15s ease" }} />
                  <Typography variant="caption" sx={{ fontWeight: isSelected ? 700 : 400, color: isSelected ? opt.color : "text.secondary", lineHeight: 1 }}>
                    {opt.label}
                  </Typography>
                  {isSelected && <Check sx={{ fontSize: 11, color: opt.color }} />}
                </Box>
              );
            })}
          </Box>
        </Box>

        <Box sx={{ height: "1px", bgcolor: divC }} />

        {/* Estratégico */}
        <Box>
          <SectionLabel icon={Insights} label="Estratégico" color="#8b5cf6" />
          <Box sx={{ display: "flex", gap: 0.75 }}>
            {STRATEGIC_OPTIONS.map((opt) => {
              const isSelected = draft.strategic === opt.value;
              return (
                <Box
                  key={opt.value}
                  onClick={() => setDraft((prev) => ({ ...prev, strategic: opt.value }))}
                  sx={{
                    flex: 1, textAlign: "center",
                    px: 1.5, py: 0.75, borderRadius: 2, cursor: "pointer",
                    border: "1.5px solid",
                    borderColor: isSelected ? "#8b5cf6" : divC,
                    bgcolor: isSelected ? "rgba(139,92,246,0.12)" : surf,
                    transition: "all 0.15s ease",
                    "&:hover": { bgcolor: isSelected ? "rgba(139,92,246,0.18)" : hov },
                  }}
                >
                  <Typography variant="caption" sx={{ fontWeight: isSelected ? 700 : 400, color: isSelected ? "#8b5cf6" : "text.secondary", lineHeight: 1 }}>
                    {opt.label}
                  </Typography>
                </Box>
              );
            })}
          </Box>
        </Box>

        {/* Times — shown if user has teams OR is admin */}
        {teams.length >= 1 && (
          <>
            <Box sx={{ height: "1px", bgcolor: divC }} />
            <Box>
              <SectionLabel icon={Groups} label="Setores" color="#7c3aed" />
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.75 }}>
                <Box
                  onClick={() => setDraft((prev) => ({ ...prev, teamIds: [] }))}
                  sx={{
                    display: "flex", alignItems: "center", gap: 0.75,
                    px: 1.25, py: 0.6, borderRadius: 99, cursor: "pointer",
                    border: "1.5px solid",
                    borderColor: draft.teamIds.length === 0 ? "#7c3aed" : divC,
                    bgcolor: draft.teamIds.length === 0 ? "rgba(124,58,237,0.1)" : "transparent",
                    transition: "all 0.15s ease",
                    "&:hover": { bgcolor: draft.teamIds.length === 0 ? "rgba(124,58,237,0.16)" : hov },
                  }}
                >
                  <Typography variant="caption" sx={{ fontWeight: draft.teamIds.length === 0 ? 600 : 400, color: draft.teamIds.length === 0 ? "#7c3aed" : "text.secondary", lineHeight: 1 }}>
                    Todos
                  </Typography>
                </Box>
                {teams.map((team) => {
                  const isChecked = draft.teamIds.includes(team.id);
                  return (
                    <Box
                      key={team.id}
                      onClick={() => toggleTeam(team.id)}
                      sx={{
                        display: "flex", alignItems: "center", gap: 0.75,
                        px: 1.25, py: 0.6, borderRadius: 99, cursor: "pointer",
                        border: "1.5px solid",
                        borderColor: isChecked ? "#7c3aed" : divC,
                        bgcolor: isChecked ? "rgba(124,58,237,0.1)" : "transparent",
                        transition: "all 0.15s ease",
                        "&:hover": { bgcolor: isChecked ? "rgba(124,58,237,0.16)" : hov },
                      }}
                    >
                      <Typography variant="caption" sx={{ fontWeight: isChecked ? 600 : 400, color: isChecked ? "#7c3aed" : "text.secondary", lineHeight: 1 }}>
                        {team.name}
                      </Typography>
                      {isChecked && <Check sx={{ fontSize: 11, color: "#7c3aed" }} />}
                    </Box>
                  );
                })}
              </Box>
            </Box>
          </>
        )}

        <Box sx={{ height: "1px", bgcolor: divC }} />

        {/* Responsável */}
        <Box>
          <SectionLabel icon={Person} label="Responsável" color="#d97706" />
          <AvatarSelectRow users={responsaveis} selectedId={draft.responsavelId} onSelect={(id) => setDraft((prev) => ({ ...prev, responsavelId: id }))} color="#d97706" />
        </Box>

        <Box sx={{ height: "1px", bgcolor: divC }} />

        {/* Participante */}
        <Box>
          <SectionLabel icon={Person} label="Participante" color="#06b6d4" />
          <AvatarSelectRow users={participantes} selectedId={draft.participanteId} onSelect={(id) => setDraft((prev) => ({ ...prev, participanteId: id }))} color="#06b6d4" />
        </Box>
      </DialogContent>

      {/* ── Footer ── */}
      <Box
        sx={{
          px: 2.5, py: 2,
          borderTop: "1px solid", borderColor: divC,
          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 1.5,
          bgcolor: isDark ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.015)",
        }}
      >
        <Button
          variant="text"
          size="small"
          onClick={handleClear}
          disabled={draftCount === 0}
          sx={{
            color: draftCount > 0 ? "#ef4444" : "text.disabled",
            fontWeight: 600, fontSize: "0.8rem",
            "&:hover": { bgcolor: "rgba(239,68,68,0.08)" },
            "&.Mui-disabled": { color: "text.disabled" },
          }}
        >
          Limpar tudo
        </Button>
        <Button
          variant="contained"
          size="small"
          onClick={handleApply}
          sx={{
            px: 2.5, fontWeight: 700, fontSize: "0.85rem",
            background: "linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)",
            boxShadow: "0 4px 12px rgba(99,102,241,0.3)",
            borderRadius: 2,
            "&:hover": {
              background: "linear-gradient(135deg, #5558e3 0%, #7c4fe0 100%)",
              boxShadow: "0 6px 16px rgba(99,102,241,0.4)",
            },
          }}
        >
          Aplicar
        </Button>
      </Box>
    </Dialog>
  );
}
