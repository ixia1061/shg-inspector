import { InspectionChecklist } from "@/components/inspector/InspectionChecklist";
import { PRACTICE_EXTINGUISHER } from "@/lib/utils/practice";

/** TEST QR을 스캔하면 열리는 화면. 실제 점검 화면과 같지만 아무것도 저장하지 않는다. */
export default function PracticePage() {
  return <InspectionChecklist extinguisher={PRACTICE_EXTINGUISHER} practice />;
}
