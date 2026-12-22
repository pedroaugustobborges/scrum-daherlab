import { useState, useEffect, useRef, useMemo } from 'react'
import {
  Autocomplete,
  Box,
  TextField,
  Typography,
  InputAdornment,
  FormControl,
  InputLabel,
  Select,
  OutlinedInput,
  MenuItem,
  Chip,
  Checkbox,
  ListItemText,
  CircularProgress,
  alpha,
  Avatar,
  Switch,
  Tooltip,
  Divider,
} from '@mui/material'
import {
  Assignment,
  Description,
  CalendarToday,
  Groups,
  Insights,
  TrendingUp,
  PersonAdd,
  Person,
} from '@mui/icons-material'
import toast from 'react-hot-toast'
import { supabase } from '@/lib/supabase'
import type { WizardData } from '@/types/hybrid'

interface WizardStepBasicInfoProps {
  data: WizardData
  onChange: (updates: Partial<WizardData>) => void
}

interface Team {
  id: string
  name: string
}

interface TeamMemberRow {
  teamId: string
  userId: string
  role: string
  fullName: string
  avatarUrl: string | null
}

interface DisplayParticipant {
  userId: string
  userName: string
  avatarUrl: string | null
  roles: string[]
  included: boolean
  fromTeamId: string
  fromTeamName: string
}

interface UserSearchResult {
  id: string
  full_name: string | null
  avatar_url: string | null
}

const roleOptions = [
  { value: 'responsavel',   label: 'Responsável',   color: '#f59e0b' },
  { value: 'product_owner', label: 'Product Owner', color: '#6366f1' },
  { value: 'scrum_master',  label: 'Scrum Master',  color: '#8b5cf6' },
  { value: 'developer',     label: 'Developer',     color: '#10b981' },
  { value: 'stakeholder',   label: 'Stakeholder',   color: '#6b7280' },
]

const ROLE_PRIORITY = ['responsavel', 'product_owner', 'scrum_master', 'developer', 'stakeholder']

const getPrimaryRole = (roles: string[]): string => {
  for (const r of ROLE_PRIORITY) {
    if (roles.includes(r)) return r
  }
  return roles[0] ?? 'developer'
}

const statusOptions = [
  { value: 'active',    label: 'Ativo',      color: '#10b981' },
  { value: 'on-hold',   label: 'Em Espera',  color: '#f59e0b' },
  { value: 'completed', label: 'Concluído',  color: '#6366f1' },
  { value: 'archived',  label: 'Arquivado',  color: '#6b7280' },
]

export default function WizardStepBasicInfo({
  data,
  onChange,
}: WizardStepBasicInfoProps) {
  const [teams, setTeams] = useState<Team[]>([])
  const [teamsLoading, setTeamsLoading] = useState(false)

  // All team member rows — loaded once alongside teams
  const [allTeamMembers, setAllTeamMembers] = useState<TeamMemberRow[]>([])

  // Per-user overrides set by the user (roles / included toggle)
  const [participantOverrides, setParticipantOverrides] = useState<
    Record<string, { roles?: string[]; included?: boolean }>
  >({})

  // Individually-added users (not from any selected team)
  const [extraParticipants, setExtraParticipants] = useState<TeamMemberRow[]>([])
  const searchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [userSearchInput, setUserSearchInput] = useState('')
  const [userSearchOptions, setUserSearchOptions] = useState<UserSearchResult[]>([])
  const [userSearchLoading, setUserSearchLoading] = useState(false)

  useEffect(() => {
    fetchTeams()
  }, [])

  const fetchTeams = async () => {
    setTeamsLoading(true)
    try {
      // ── 1. Fetch all accessible teams ──
      const { data: allTeams, error: teamsError } = await supabase
        .from('teams')
        .select('id, name')
        .order('name')

      if (teamsError) throw teamsError
      const resolvedTeams: Team[] = allTeams || []
      setTeams(resolvedTeams)

      // ── 2. Eagerly load all member rows + profiles for those teams ──
      if (resolvedTeams.length > 0) {
        const teamIds = resolvedTeams.map((t) => t.id)

        const { data: memberRows, error: mErr } = await supabase
          .from('team_members')
          .select('team_id, user_id, role')
          .in('team_id', teamIds)

        if (mErr) throw mErr

        const rows = memberRows || []
        const uniqueUserIds = [...new Set(rows.map((r: any) => r.user_id))]

        const profileMap = new Map<string, any>()
        if (uniqueUserIds.length > 0) {
          const { data: profileRows, error: pErr } = await supabase
            .from('profiles')
            .select('id, full_name, avatar_url')
            .in('id', uniqueUserIds)

          if (pErr) throw pErr
          ;(profileRows || []).forEach((p: any) => profileMap.set(p.id, p))
        }

        setAllTeamMembers(
          rows.map((r: any) => {
            const p = profileMap.get(r.user_id) ?? {}
            return {
              teamId: r.team_id,
              userId: r.user_id,
              role: r.role ?? 'developer',
              fullName: p.full_name ?? 'Sem nome',
              avatarUrl: p.avatar_url ?? null,
            }
          }),
        )
      }
    } catch (error) {
      console.error('Error fetching teams:', error)
      toast.error('Erro ao carregar setores')
    } finally {
      setTeamsLoading(false)
    }
  }

  // ── Synchronous derivation — no async, no race conditions ──
  const displayParticipants = useMemo<DisplayParticipant[]>(() => {
    const teamSet = new Set(data.selectedTeams)
    const teamNameMap = new Map(teams.map((t) => [t.id, t.name]))
    const seen = new Set<string>()
    const items: DisplayParticipant[] = []

    // Team members from selected teams
    allTeamMembers
      .filter((tm) => teamSet.has(tm.teamId))
      .forEach((tm) => {
        if (seen.has(tm.userId)) return
        seen.add(tm.userId)
        const ov = participantOverrides[tm.userId] ?? {}
        items.push({
          userId: tm.userId,
          userName: tm.fullName,
          avatarUrl: tm.avatarUrl,
          roles: ov.roles ?? [tm.role],
          included: ov.included ?? true,
          fromTeamId: tm.teamId,
          fromTeamName: teamNameMap.get(tm.teamId) ?? 'Time',
        })
      })

    // Individually-added participants (outside any team)
    extraParticipants.forEach((ep) => {
      if (seen.has(ep.userId)) return
      seen.add(ep.userId)
      const ov = participantOverrides[ep.userId] ?? {}
      items.push({
        userId: ep.userId,
        userName: ep.fullName,
        avatarUrl: ep.avatarUrl,
        roles: ov.roles ?? [ep.role],
        included: ov.included ?? true,
        fromTeamId: '',
        fromTeamName: 'Individual',
      })
    })

    return items.sort((a, b) => {
      const pa = ROLE_PRIORITY.indexOf(getPrimaryRole(a.roles))
      const pb = ROLE_PRIORITY.indexOf(getPrimaryRole(b.roles))
      const sa = pa === -1 ? 99 : pa
      const sb = pb === -1 ? 99 : pb
      if (sa !== sb) return sa - sb
      return a.userName.localeCompare(b.userName)
    })
  }, [data.selectedTeams, allTeamMembers, teams, participantOverrides, extraParticipants])

  // Keep WizardData.projectParticipants in sync (only included ones)
  useEffect(() => {
    onChange({
      projectParticipants: displayParticipants
        .filter((p) => p.included)
        .map((p) => ({ userId: p.userId, roles: p.roles })),
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayParticipants])

  // ── Handlers ──
  const handleUserSearch = (query: string) => {
    setUserSearchInput(query)
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current)
    if (!query || query.length < 2) {
      setUserSearchOptions([])
      return
    }
    searchTimeoutRef.current = setTimeout(() => searchUsers(query), 300)
  }

  const searchUsers = async (query: string) => {
    setUserSearchLoading(true)
    try {
      const { data: results } = await supabase
        .from('profiles')
        .select('id, full_name, avatar_url')
        .ilike('full_name', `%${query}%`)
        .limit(10)
      const alreadyListed = new Set(displayParticipants.map((p) => p.userId))
      setUserSearchOptions(
        (results || []).filter((u: any) => !alreadyListed.has(u.id))
      )
    } catch {
      setUserSearchOptions([])
    } finally {
      setUserSearchLoading(false)
    }
  }

  const addIndividualUser = (user: UserSearchResult) => {
    setExtraParticipants((prev) => [
      ...prev,
      {
        teamId: '',
        userId: user.id,
        role: 'developer',
        fullName: user.full_name || 'Sem nome',
        avatarUrl: user.avatar_url,
      },
    ])
    setUserSearchInput('')
    setUserSearchOptions([])
  }

  const toggleParticipant = (userId: string) => {
    setParticipantOverrides((prev) => {
      const cur = prev[userId] ?? {}
      return { ...prev, [userId]: { ...cur, included: !(cur.included ?? true) } }
    })
  }

  const updateRoles = (userId: string, newRoles: string[]) => {
    if (newRoles.length === 0) return
    setParticipantOverrides((prev) => {
      const next = { ...prev }
      if (newRoles.includes('responsavel')) {
        displayParticipants.forEach((p) => {
          if (p.userId !== userId && p.roles.includes('responsavel')) {
            next[p.userId] = {
              ...(next[p.userId] ?? {}),
              roles: (next[p.userId]?.roles ?? p.roles).filter((r) => r !== 'responsavel'),
            }
          }
        })
      }
      next[userId] = { ...(next[userId] ?? {}), roles: newRoles }
      return next
    })
  }

  const toggleAll = (included: boolean) => {
    const updates: Record<string, { roles?: string[]; included: boolean }> = {}
    displayParticipants.forEach((p) => {
      updates[p.userId] = { ...(participantOverrides[p.userId] ?? {}), included }
    })
    setParticipantOverrides((prev) => ({ ...prev, ...updates }))
  }

  const getRoleConfig = (role: string) =>
    roleOptions.find((r) => r.value === role) ?? roleOptions[2]

  const includedCount = displayParticipants.filter((p) => p.included).length

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <Box>
        <Typography variant="h6" fontWeight={600} gutterBottom>
          Informações Básicas
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Defina o nome, descrição e datas do seu projeto
        </Typography>
      </Box>

      {/* Project Name */}
      <TextField
        fullWidth
        label="Nome do Projeto"
        value={data.name}
        onChange={(e) => onChange({ name: e.target.value })}
        required
        placeholder="Ex: Sistema de Gestão Financeira"
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <Assignment sx={{ color: '#6366f1' }} />
            </InputAdornment>
          ),
        }}
        sx={{
          '& .MuiOutlinedInput-root': {
            fontSize: '1.1rem',
            fontWeight: 500,
          },
        }}
      />

      {/* Description */}
      <Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
          <Description sx={{ color: '#6366f1', fontSize: 20 }} />
          <Typography variant="body2" fontWeight={600} color="text.secondary">
            Descrição
          </Typography>
          <Chip
            label="Obrigatório"
            size="small"
            sx={{
              height: 20,
              fontSize: '0.65rem',
              bgcolor: 'rgba(239, 68, 68, 0.1)',
              color: '#ef4444',
            }}
          />
        </Box>
        <TextField
          fullWidth
          value={data.description}
          onChange={(e) => onChange({ description: e.target.value })}
          multiline
          rows={3}
          placeholder="Descreva os objetivos e escopo do projeto..."
          error={!data.description.trim()}
          helperText={
            !data.description.trim()
              ? 'Uma boa descrição ajuda o setor a entender o propósito do projeto.'
              : ''
          }
          sx={{
            '& .MuiOutlinedInput-root': {
              '&.Mui-error fieldset': { borderColor: 'rgba(239,68,68,0.5)' },
            },
          }}
        />
      </Box>

      {/* Strategic Planning */}
      <Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
          <Insights sx={{ color: '#8b5cf6', fontSize: 20 }} />
          <Typography variant="body2" fontWeight={600} color="text.secondary">
            Planejamento Estratégico
          </Typography>
          <Chip
            label="Obrigatório"
            size="small"
            sx={{
              height: 20,
              fontSize: '0.65rem',
              bgcolor: 'rgba(239, 68, 68, 0.1)',
              color: '#ef4444',
            }}
          />
        </Box>
        <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
          {[
            {
              value: true,
              label: 'Sim',
              description: 'Faz parte do planejamento estratégico da organização',
              color: '#10b981',
            },
            {
              value: false,
              label: 'Não',
              description: 'Projeto operacional ou tático',
              color: '#6b7280',
            },
          ].map(({ value, label, description, color }) => {
            const selected = data.strategic_planning === value
            return (
              <Box
                key={String(value)}
                onClick={() => onChange({ strategic_planning: value })}
                sx={{
                  p: 2,
                  borderRadius: 2,
                  border: '2px solid',
                  borderColor: selected ? color : 'rgba(0,0,0,0.12)',
                  bgcolor: selected ? alpha(color, 0.06) : 'transparent',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  '&:hover': {
                    borderColor: color,
                    bgcolor: alpha(color, 0.04),
                  },
                }}
              >
                <Typography
                  variant="body1"
                  fontWeight={700}
                  sx={{ color: selected ? color : 'text.primary', mb: 0.5 }}
                >
                  {label}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {description}
                </Typography>
              </Box>
            )
          })}
        </Box>
        {data.strategic_planning === null && (
          <Typography variant="caption" color="error" sx={{ display: 'block', mt: 1 }}>
            Selecione uma opção para continuar.
          </Typography>
        )}
      </Box>

      {/* Status */}
      <TextField
        fullWidth
        select
        label="Status Inicial"
        value={data.status}
        onChange={(e) => onChange({ status: e.target.value })}
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <TrendingUp sx={{ color: '#6366f1' }} />
            </InputAdornment>
          ),
        }}
      >
        {statusOptions.map((option) => (
          <MenuItem key={option.value} value={option.value}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Box
                sx={{
                  width: 12,
                  height: 12,
                  borderRadius: '50%',
                  backgroundColor: option.color,
                }}
              />
              {option.label}
            </Box>
          </MenuItem>
        ))}
      </TextField>

      {/* Setores Responsáveis */}
      <Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
          <Groups sx={{ color: '#6366f1', fontSize: 20 }} />
          <Typography variant="body2" fontWeight={600} color="text.secondary">
            Setores Responsáveis
          </Typography>
          <Chip
            label="Obrigatório"
            size="small"
            sx={{
              height: 20,
              fontSize: '0.65rem',
              bgcolor: 'rgba(239, 68, 68, 0.1)',
              color: '#ef4444',
            }}
          />
        </Box>
        <FormControl fullWidth error={data.selectedTeams.length === 0}>
          <InputLabel id="teams-select-label">Selecione os setores *</InputLabel>
          <Select
            labelId="teams-select-label"
            multiple
            value={data.selectedTeams}
            onChange={(e) =>
              onChange({ selectedTeams: e.target.value as string[] })
            }
            input={<OutlinedInput label="Selecione os setores *" />}
            disabled={teamsLoading}
            renderValue={(selected) => (
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                {(selected as string[]).map((value) => {
                  const team = teams.find((t) => t.id === value)
                  return (
                    <Chip
                      key={value}
                      label={team?.name || value}
                      size="small"
                      sx={{
                        bgcolor: 'rgba(99, 102, 241, 0.1)',
                        color: '#6366f1',
                        fontWeight: 600,
                      }}
                    />
                  )
                })}
              </Box>
            )}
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
                    checked={data.selectedTeams.indexOf(team.id) > -1}
                    sx={{
                      color: '#6366f1',
                      '&.Mui-checked': { color: '#6366f1' },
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
          color={data.selectedTeams.length === 0 ? 'error' : 'text.secondary'}
          sx={{ display: 'block', mt: 1 }}
        >
          {data.selectedTeams.length === 0
            ? 'É necessário selecionar pelo menos um setor para criar o projeto.'
            : 'Somente membros destes setores terão acesso ao projeto.'}
        </Typography>
      </Box>

      {/* ── Equipe do Projeto ── */}
      <Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
          <PersonAdd sx={{ color: '#6366f1', fontSize: 20 }} />
          <Typography variant="body2" fontWeight={600} color="text.secondary">
            Equipe do Projeto
          </Typography>
          <Chip
            label="Opcional"
            size="small"
            sx={{
              height: 20,
              fontSize: '0.65rem',
              bgcolor: 'rgba(107,114,128,0.1)',
              color: '#6b7280',
            }}
          />
        </Box>

        {/* Loading — teams are still being fetched */}
        {teamsLoading ? (
          <Box
            sx={{
              border: '1.5px solid rgba(99,102,241,0.15)',
              borderRadius: 2.5,
              overflow: 'hidden',
            }}
          >
            {[0, 1, 2].map((i) => (
              <Box
                key={i}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1.5,
                  px: 2,
                  py: 1.5,
                  borderBottom: i < 2 ? '1px solid rgba(0,0,0,0.05)' : 'none',
                }}
              >
                <Box sx={{ width: 36, height: 36, borderRadius: '50%', bgcolor: 'rgba(99,102,241,0.08)', flexShrink: 0 }} />
                <Box sx={{ flex: 1 }}>
                  <Box sx={{ height: 12, width: '40%', borderRadius: 1, bgcolor: 'rgba(0,0,0,0.07)', mb: 0.75 }} />
                  <Box sx={{ height: 10, width: '25%', borderRadius: 1, bgcolor: 'rgba(0,0,0,0.05)' }} />
                </Box>
                <Box sx={{ width: 130, height: 32, borderRadius: 1, bgcolor: 'rgba(0,0,0,0.05)' }} />
                <Box sx={{ width: 40, height: 22, borderRadius: 10, bgcolor: 'rgba(0,0,0,0.05)' }} />
              </Box>
            ))}
          </Box>

        /* No teams selected yet and no individual participants */
        ) : data.selectedTeams.length === 0 && displayParticipants.length === 0 ? (
          <Box
            sx={{
              border: '1.5px dashed rgba(99,102,241,0.2)',
              borderRadius: 2.5,
              py: 3,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 0.5,
              bgcolor: 'rgba(99,102,241,0.015)',
            }}
          >
            <Groups sx={{ fontSize: 32, color: 'rgba(99,102,241,0.3)' }} />
            <Typography variant="body2" color="text.disabled" fontWeight={500}>
              Selecione os setores acima
            </Typography>
            <Typography variant="caption" color="text.disabled">
              Os membros aparecerão aqui para configurar a participação
            </Typography>
          </Box>

        /* Teams selected but no members found */
        ) : displayParticipants.length === 0 ? (
          <Box
            sx={{
              border: '1.5px dashed rgba(99,102,241,0.2)',
              borderRadius: 2.5,
              py: 3,
              textAlign: 'center',
              bgcolor: 'rgba(99,102,241,0.015)',
            }}
          >
            <Typography variant="body2" color="text.disabled">
              Nenhum membro encontrado nos setores selecionados
            </Typography>
          </Box>

        /* Participant list */
        ) : (
          <Box
            sx={{
              border: '1.5px solid rgba(99,102,241,0.18)',
              borderRadius: 2.5,
              overflow: 'hidden',
            }}
          >
            {/* Header row */}
            <Box
              sx={{
                px: 2,
                py: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                bgcolor: 'rgba(99,102,241,0.04)',
                borderBottom: '1px solid rgba(99,102,241,0.1)',
              }}
            >
              <Typography variant="caption" fontWeight={600} color="text.secondary">
                {includedCount} de {displayParticipants.length} participantes selecionados
              </Typography>
              <Box sx={{ display: 'flex', gap: 1 }}>
                {['Marcar todos', 'Desmarcar todos'].map((label, i) => (
                  <Typography
                    key={label}
                    variant="caption"
                    fontWeight={600}
                    onClick={() => toggleAll(i === 0)}
                    sx={{
                      color: i === 0 ? '#6366f1' : '#6b7280',
                      cursor: 'pointer',
                      '&:hover': { textDecoration: 'underline' },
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
            <Box sx={{ maxHeight: 300, overflowY: 'auto' }}>
              {displayParticipants.map((participant, index) => {
                const rc = getRoleConfig(getPrimaryRole(participant.roles))
                return (
                  <Box key={participant.userId}>
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1.5,
                        px: 2,
                        py: 1.25,
                        transition: 'background 0.15s, opacity 0.2s',
                        opacity: participant.included ? 1 : 0.45,
                        '&:hover': {
                          bgcolor: participant.included
                            ? alpha(rc.color, 0.04)
                            : 'rgba(0,0,0,0.02)',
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
                          fontSize: '0.85rem',
                          fontWeight: 700,
                          border: `2px solid ${alpha(rc.color, 0.25)}`,
                          flexShrink: 0,
                        }}
                      >
                        {participant.userName.charAt(0).toUpperCase()}
                      </Avatar>

                      {/* Name + team badge */}
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Typography variant="body2" fontWeight={600} noWrap sx={{ lineHeight: 1.3 }}>
                          {participant.userName}
                        </Typography>
                        <Chip
                          label={participant.fromTeamName}
                          size="small"
                          icon={
                            participant.fromTeamName === 'Individual'
                              ? <Person sx={{ fontSize: '10px !important' }} />
                              : <Groups sx={{ fontSize: '10px !important' }} />
                          }
                          sx={{
                            mt: 0.4,
                            height: 16,
                            fontSize: '0.6rem',
                            fontWeight: 600,
                            bgcolor: participant.fromTeamName === 'Individual'
                              ? 'rgba(245,158,11,0.1)'
                              : 'rgba(99,102,241,0.08)',
                            color: participant.fromTeamName === 'Individual'
                              ? '#f59e0b'
                              : '#6366f1',
                            '& .MuiChip-label': { px: 0.75 },
                            '& .MuiChip-icon': { ml: 0.5 },
                          }}
                        />
                      </Box>

                      {/* Role selector */}
                      <Tooltip
                        title={participant.included ? 'Funções neste projeto' : 'Ative para definir as funções'}
                        placement="top"
                      >
                        <span>
                          <Select
                            multiple
                            size="small"
                            value={participant.roles}
                            onChange={(e) => {
                              const newRoles = e.target.value as string[]
                              if (newRoles.length > 0) updateRoles(participant.userId, newRoles)
                            }}
                            disabled={!participant.included}
                            renderValue={(selected) => (
                              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.25, py: 0.25 }}>
                                {(selected as string[]).map((val) => {
                                  const rc2 = roleOptions.find((r) => r.value === val) ?? roleOptions[3]
                                  return (
                                    <Chip
                                      key={val}
                                      label={rc2.label}
                                      size="small"
                                      sx={{
                                        height: 18,
                                        fontSize: '0.6rem',
                                        fontWeight: 600,
                                        bgcolor: alpha(rc2.color, 0.15),
                                        color: rc2.color,
                                        '& .MuiChip-label': { px: 0.75 },
                                      }}
                                    />
                                  )
                                })}
                              </Box>
                            )}
                            sx={{
                              minWidth: 160,
                              flexShrink: 0,
                              '& .MuiOutlinedInput-notchedOutline': {
                                borderColor: participant.included
                                  ? alpha(rc.color, 0.35)
                                  : 'rgba(0,0,0,0.1)',
                              },
                              '&:hover .MuiOutlinedInput-notchedOutline': {
                                borderColor: rc.color,
                              },
                              '& .MuiSelect-select': { py: '6px' },
                            }}
                          >
                            {roleOptions.map((opt) => (
                              <MenuItem key={opt.value} value={opt.value}>
                                <Checkbox
                                  checked={participant.roles.includes(opt.value)}
                                  size="small"
                                  sx={{ color: opt.color, '&.Mui-checked': { color: opt.color }, p: 0.5 }}
                                />
                                <Box
                                  sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: opt.color, flexShrink: 0, mr: 1 }}
                                />
                                <ListItemText primary={opt.label} primaryTypographyProps={{ fontSize: '0.8rem' }} />
                              </MenuItem>
                            ))}
                          </Select>
                        </span>
                      </Tooltip>

                      {/* Include / exclude toggle */}
                      <Tooltip
                        title={participant.included ? 'Excluir do projeto' : 'Incluir no projeto'}
                        placement="top"
                      >
                        <Switch
                          checked={participant.included}
                          onChange={() => toggleParticipant(participant.userId)}
                          size="small"
                          sx={{
                            flexShrink: 0,
                            '& .MuiSwitch-switchBase.Mui-checked': { color: '#6366f1' },
                            '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': {
                              bgcolor: '#6366f1',
                            },
                          }}
                        />
                      </Tooltip>
                    </Box>

                    {index < displayParticipants.length - 1 && (
                      <Divider sx={{ borderColor: 'rgba(0,0,0,0.05)' }} />
                    )}
                  </Box>
                )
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
              getOptionLabel={(opt) => opt.full_name || 'Sem nome'}
              inputValue={userSearchInput}
              onInputChange={(_, value) => handleUserSearch(value)}
              onChange={(_, value) => {
                if (value) addIndividualUser(value as UserSearchResult)
              }}
              loading={userSearchLoading}
              filterOptions={(x) => x}
              isOptionEqualToValue={(opt, val) => opt.id === val.id}
              noOptionsText={
                userSearchInput.length < 2
                  ? 'Digite pelo menos 2 caracteres...'
                  : 'Nenhum usuário encontrado'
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
                          <PersonAdd sx={{ color: '#6366f1', fontSize: 18 }} />
                        </InputAdornment>
                        {params.InputProps.startAdornment}
                      </>
                    ),
                    endAdornment: (
                      <>
                        {userSearchLoading && (
                          <CircularProgress size={16} sx={{ color: '#6366f1', mr: 1 }} />
                        )}
                        {params.InputProps.endAdornment}
                      </>
                    ),
                  }}
                  sx={{
                    '& .MuiOutlinedInput-root': {
                      borderRadius: 2,
                      fontSize: '0.875rem',
                      '& .MuiOutlinedInput-notchedOutline': {
                        borderColor: 'rgba(99,102,241,0.25)',
                      },
                      '&:hover .MuiOutlinedInput-notchedOutline': {
                        borderColor: 'rgba(99,102,241,0.5)',
                      },
                      '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                        borderColor: '#6366f1',
                      },
                    },
                  }}
                />
              )}
              renderOption={(props, opt) => (
                <Box
                  component="li"
                  {...props}
                  sx={{ display: 'flex', alignItems: 'center', gap: 1.5, px: 1.5, py: 0.75 }}
                >
                  <Avatar
                    src={opt.avatar_url || undefined}
                    sx={{
                      width: 28,
                      height: 28,
                      fontSize: '0.75rem',
                      bgcolor: '#6366f1',
                      flexShrink: 0,
                    }}
                  >
                    {(opt.full_name || '?').charAt(0).toUpperCase()}
                  </Avatar>
                  <Typography variant="body2">{opt.full_name || 'Sem nome'}</Typography>
                </Box>
              )}
            />
          </Box>
        )}

        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          Escolha quais membros participarão deste projeto e sua função — independente do papel no setor.
        </Typography>
      </Box>

      {/* Dates */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
          gap: 2,
        }}
      >
        <TextField
          fullWidth
          type="date"
          label="Data de Início"
          value={data.start_date}
          onChange={(e) => onChange({ start_date: e.target.value })}
          InputLabelProps={{ shrink: true }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <CalendarToday sx={{ color: '#6366f1', fontSize: 20 }} />
              </InputAdornment>
            ),
          }}
        />

        <TextField
          fullWidth
          type="date"
          label="Data de Término"
          value={data.end_date}
          onChange={(e) => onChange({ end_date: e.target.value })}
          InputLabelProps={{ shrink: true }}
          InputProps={{
            startAdornment: (
              <InputAdornment position="start">
                <CalendarToday sx={{ color: '#6366f1', fontSize: 20 }} />
              </InputAdornment>
            ),
          }}
          inputProps={{
            min: data.start_date,
          }}
        />
      </Box>
    </Box>
  )
}
