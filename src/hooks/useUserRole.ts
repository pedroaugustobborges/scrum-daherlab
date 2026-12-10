import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'

interface UseUserRoleResult {
  isStakeholder: boolean
  canEdit: boolean
  role: string | null
  loading: boolean
  refetch: () => void
}

/**
 * Hook to check the current user's role in a specific team or project context.
 * A stakeholder can only view data, not edit/create/delete.
 *
 * @param projectId - Optional project ID to check user's role in teams associated with the project
 * @param teamId - Optional team ID to check user's role directly in the team
 */
export function useUserRole(projectId?: string, teamId?: string): UseUserRoleResult {
  const { user } = useAuth()
  const [isStakeholder, setIsStakeholder] = useState(false)
  const [role, setRole] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const fetchUserRole = useCallback(async () => {
    if (!user?.id) {
      setLoading(false)
      return
    }

    setLoading(true)

    try {
      let userRole: string | null = null

      if (teamId) {
        // Direct team membership check
        const { data, error } = await supabase
          .from('team_members')
          .select('role')
          .eq('team_id', teamId)
          .eq('user_id', user.id)
          .single()

        if (error && error.code !== 'PGRST116') {
          console.error('Error fetching user role:', error)
        }
        userRole = data?.role || null
      } else if (projectId) {
        // 1. Check project_members (project-scoped role — the new source of truth)
        const { data: pmData, error: pmError } = await supabase
          .from('project_members')
          .select('role')
          .eq('project_id', projectId)
          .eq('user_id', user.id)
          .maybeSingle()

        if (!pmError && pmData?.role) {
          userRole = pmData.role
        } else {
          // 2. Legacy fallback: derive role from team membership
          const teamIdsSet = new Set<string>()

          const { data: projectTeamsData } = await supabase
            .from('project_teams')
            .select('team_id')
            .eq('project_id', projectId)

          ;(projectTeamsData || []).forEach((pt: any) => {
            if (pt.team_id) teamIdsSet.add(pt.team_id)
          })

          const { data: sprintsData } = await supabase
            .from('sprints')
            .select('team_id')
            .eq('project_id', projectId)

          ;(sprintsData || []).forEach((s: any) => {
            if (s.team_id) teamIdsSet.add(s.team_id)
          })

          const teamIds = Array.from(teamIdsSet)
          if (teamIds.length > 0) {
            const { data: memberData } = await supabase
              .from('team_members')
              .select('role')
              .eq('user_id', user.id)
              .in('team_id', teamIds)

            if (memberData && memberData.length > 0) {
              const roles = memberData.map((d: any) => d.role)
              const allStakeholder = roles.every((r) => r === 'stakeholder')
              userRole = allStakeholder
                ? 'stakeholder'
                : roles.find((r) => r !== 'stakeholder') || roles[0]
            }
          }
        }
      }

      setRole(userRole)
      setIsStakeholder(userRole === 'stakeholder')
    } catch (error) {
      console.error('Error in useUserRole:', error)
    } finally {
      setLoading(false)
    }
  }, [user?.id, projectId, teamId])

  useEffect(() => {
    fetchUserRole()
  }, [fetchUserRole])

  return {
    isStakeholder,
    canEdit: !isStakeholder && role !== null,
    role,
    loading,
    refetch: fetchUserRole,
  }
}

/**
 * Hook to check the current user's role across all their team memberships.
 * Returns information about whether the user is a stakeholder in any/all teams.
 */
export function useUserRoles(): {
  roles: Array<{ teamId: string; teamName: string; role: string }>
  isStakeholderInAnyTeam: boolean
  loading: boolean
  refetch: () => void
} {
  const { user } = useAuth()
  const [roles, setRoles] = useState<Array<{ teamId: string; teamName: string; role: string }>>([])
  const [loading, setLoading] = useState(true)

  const fetchRoles = useCallback(async () => {
    if (!user?.id) {
      setLoading(false)
      return
    }

    setLoading(true)

    try {
      const { data, error } = await supabase
        .from('team_members')
        .select(`
          role,
          team_id,
          team:teams(name)
        `)
        .eq('user_id', user.id)

      if (error) {
        console.error('Error fetching user roles:', error)
        return
      }

      const userRoles = (data || []).map((d: any) => ({
        teamId: d.team_id,
        teamName: d.team?.name || 'Unknown Team',
        role: d.role,
      }))

      setRoles(userRoles)
    } catch (error) {
      console.error('Error in useUserRoles:', error)
    } finally {
      setLoading(false)
    }
  }, [user?.id])

  useEffect(() => {
    fetchRoles()
  }, [fetchRoles])

  return {
    roles,
    isStakeholderInAnyTeam: roles.some((r) => r.role === 'stakeholder'),
    loading,
    refetch: fetchRoles,
  }
}
