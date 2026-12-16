"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import {
  deleteUserAction,
  toggleUserActiveAction,
  updateUserRoleAction,
} from "@/app/(admin)/users/actions";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { TableCell, TableRow } from "@/components/ui/table";
import { InspectorScopeDialog } from "@/components/admin/InspectorScopeDialog";
import { JoinCodeCard } from "@/components/admin/JoinCodeCard";
import { ProfileEditDialog } from "@/components/admin/ProfileEditDialog";
import { ResetPasswordButton } from "@/components/admin/ResetPasswordButton";
import { UserSitesDialog } from "@/components/admin/UserSitesDialog";
import { ASSIGNABLE_ROLE_ITEMS, ROLE_LABELS } from "@/lib/utils/roles";
import type { ManagementPart, Site, UserRole } from "@/types/domain";

export function UserRow({
  id,
  name,
  email,
  affiliation,
  role,
  isActive,
  scopeLabels,
  sites,
  parts,
  assignedSiteIds,
  assignedPartIds,
  scopeSiteIds,
  grantableSites,
  myWholeSiteIds,
  canManage,
  canToggleActive,
  canDelete,
  joinCode,
}: {
  id: string;
  name: string;
  email: string | null;
  /** 소속(부서·업체). 권한과 무관한 참고 정보라 관리자가 자유롭게 고칠 수 있다. */
  affiliation: string | null;
  role: UserRole;
  isActive: boolean;
  scopeLabels: string[];
  sites: Site[];
  parts: ManagementPart[];
  assignedSiteIds: string[];
  assignedPartIds: string[];
  /** 현재 점검 가능한 사업장(사업장 전체 배정 + 파트 배정을 사업장으로 환산) */
  scopeSiteIds: string[];
  /** 내가 부여할 수 있는 사업장(범위 변경 다이얼로그에 보이는 목록) */
  grantableSites: Site[];
  /** 내가 통째로 담당하는 사업장 id */
  myWholeSiteIds: string[];
  /** 역할 변경·배정·삭제 가능 여부(시스템관리자만) */
  canManage: boolean;
  /** 활성/비활성 토글 가능 여부. 관리자도 자기 범위 점검자는 켜고 끌 수 있다. */
  canToggleActive: boolean;
  /** 계정 삭제 가능 여부. 관리자도 자기 범위 점검자는 삭제할 수 있다. */
  canDelete: boolean;
  /** 관리자 목록에서만 넘어온다. undefined면 가입코드 열을 그리지 않는다. */
  joinCode?: string | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [active, setActive] = useState(isActive);

  // 시스템관리자 계정은 역할 변경·비활성·삭제가 불가능하도록 잠근다.
  // 일반 관리자에게는 모든 행이 읽기 전용이다(계정 관리는 시스템관리자 몫).
  const isSuperAdminUser = role === "super_admin";
  const locked = isSuperAdminUser || !canManage;

  function handleRoleChange(value: string | null) {
    if (!value) return;
    startTransition(async () => {
      try {
        await updateUserRoleAction(id, value as UserRole);
        router.refresh();
      } catch (err) {
        toast.error("역할 변경에 실패했습니다", {
          description: err instanceof Error ? err.message : String(err),
        });
      }
    });
  }

  function handleToggleActive() {
    const next = !active;
    startTransition(async () => {
      try {
        await toggleUserActiveAction(id, next);
        setActive(next);
        router.refresh();
      } catch (err) {
        toast.error("상태 변경에 실패했습니다", {
          description: err instanceof Error ? err.message : String(err),
        });
      }
    });
  }

  function handleDelete() {
    if (
      !confirm(
        `"${name}" 계정을 삭제하시겠습니까?\n\n되돌릴 수 없습니다. 잠시 막아두려는 것이라면 [활성] 버튼으로 비활성 처리하세요.\n(점검 이력이 있는 계정은 기록 보존을 위해 삭제되지 않습니다)`
      )
    ) {
      return;
    }
    startTransition(async () => {
      try {
        await deleteUserAction(id);
        toast.success("사용자를 삭제했습니다");
        router.refresh();
      } catch (err) {
        toast.error("삭제에 실패했습니다", {
          description: err instanceof Error ? err.message : String(err),
        });
      }
    });
  }

  return (
    <TableRow>
      <TableCell className="font-medium">
        <div className="flex items-center gap-1">
          <span>{name}</span>
          {/* 시스템관리자 계정은 다른 항목과 마찬가지로 잠근다 */}
          {!isSuperAdminUser && (canManage || role === "inspector") && (
            <ProfileEditDialog userId={id} name={name} affiliation={affiliation} />
          )}
        </div>
      </TableCell>
      <TableCell className="text-sm">
        <span className={affiliation ? "" : "text-muted-foreground"}>{affiliation ?? "-"}</span>
      </TableCell>
      <TableCell className="text-muted-foreground text-sm">{email ?? "-"}</TableCell>
      <TableCell>
        {locked ? (
          <span className="inline-flex h-9 items-center rounded-md bg-primary/10 px-3 text-sm font-medium text-primary">
            {ROLE_LABELS[role] ?? role}
          </span>
        ) : (
          <Select
            items={ASSIGNABLE_ROLE_ITEMS}
            value={role}
            onValueChange={handleRoleChange}
            disabled={isPending}
          >
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="inspector">점검자</SelectItem>
              <SelectItem value="admin">관리자</SelectItem>
            </SelectContent>
          </Select>
        )}
      </TableCell>
      <TableCell className="text-muted-foreground text-sm">
        {isSuperAdminUser ? (
          <span>전체 (시스템관리자)</span>
        ) : (
          <div className="flex flex-col items-start gap-1">
            <span>{scopeLabels.length ? scopeLabels.join(", ") : "미배정"}</span>
            {canManage ? (
              // 시스템관리자는 사업장 전체/특정 파트까지 세밀하게 지정할 수 있다.
              <UserSitesDialog
                userId={id}
                userName={name}
                sites={sites}
                parts={parts}
                assignedSiteIds={assignedSiteIds}
                assignedPartIds={assignedPartIds}
              />
            ) : (
              // 일반 관리자는 자기 담당 사업장 단위로 점검자 범위를 바꾼다.
              role === "inspector" && (
                <InspectorScopeDialog
                  inspectorId={id}
                  inspectorName={name}
                  sites={grantableSites}
                  assignedSiteIds={scopeSiteIds}
                  wholeSiteIds={assignedSiteIds}
                  myWholeSiteIds={myWholeSiteIds}
                />
              )
            )}
          </div>
        )}
      </TableCell>
      {joinCode !== undefined && (
        <TableCell>
          <JoinCodeCard adminId={id} code={joinCode} canIssue />
        </TableCell>
      )}
      <TableCell>
        {isSuperAdminUser ? (
          <span className="text-muted-foreground text-sm">활성 (보호됨)</span>
        ) : canToggleActive ? (
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleToggleActive}
              disabled={isPending}
              title={active ? "누르면 비활성 처리됩니다" : "누르면 다시 사용할 수 있습니다"}
            >
              {active ? "활성" : "비활성"}
            </Button>
            <ResetPasswordButton userId={id} userName={name} />
            {canDelete && (
              <Button variant="destructive" size="sm" onClick={handleDelete} disabled={isPending}>
                삭제
              </Button>
            )}
          </div>
        ) : (
          <span className="text-muted-foreground text-sm">{active ? "활성" : "비활성"}</span>
        )}
      </TableCell>
    </TableRow>
  );
}
