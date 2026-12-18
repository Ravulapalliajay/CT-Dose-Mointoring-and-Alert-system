from django.db.models import Count, Max, Q, Sum
from rest_framework import status, viewsets
from rest_framework.response import Response
from accounts.models import Hospital, User
from accounts.permissions import IsActiveAuthenticated, IsAdminOrTechnician
from audit.utils import log_audit
from .models import Patient
from .serializers import PatientSerializer


class PatientViewSet(viewsets.ModelViewSet):
    serializer_class = PatientSerializer
    filterset_fields = ["department", "referring_doctor", "sex", "hospital"]
    search_fields = ["patient_id", "full_name", "hospital_registration_number"]
    ordering_fields = ["registration_date", "full_name", "patient_id", "created_at"]

    def get_permissions(self):
        if self.action in ("create", "update", "partial_update"):
            return [IsAdminOrTechnician()]
        return [IsActiveAuthenticated()]

    def get_queryset(self):
        user = self.request.user
        qs = (
            Patient.objects.select_related("hospital", "department", "referring_doctor")
            .annotate(
                annotated_total_scans=Count("scans", distinct=True),
                annotated_ctdivol=Sum("scans__ctdivol"),
                annotated_dlp=Sum("scans__dlp"),
                annotated_last_scan=Max("scans__scan_date"),
            )
            .all()
        )
        if user.role == User.Role.DOCTOR:
            qs = qs.filter(
                Q(referring_doctor__user=user)
                | Q(scans__referring_doctor__user=user)
                | Q(alerts__assignments__assigned_doctor__user=user)
                | (Q(department=user.department) if user.department_id else Q(pk__isnull=True))
            ).distinct()
        elif user.role == User.Role.VIEWER and user.department_id:
            qs = qs.filter(department=user.department)
        return qs

    def perform_create(self, serializer):
        hospital = serializer.validated_data.get("hospital") or self.request.user.hospital or Hospital.objects.first()
        patient = serializer.save(created_by=self.request.user, hospital=hospital)
        log_audit(
            actor=self.request.user,
            action="CREATE_PATIENT",
            model_name="Patient",
            object_id=patient.patient_id,
            summary=f"Registered patient {patient.patient_id} ({patient.full_name}).",
            new_values={
                "patient_id": patient.patient_id,
                "hospital_registration_number": patient.hospital_registration_number,
            },
            request=self.request,
        )

    def perform_update(self, serializer):
        prev = {
            "full_name": serializer.instance.full_name,
            "department": serializer.instance.department_id,
            "referring_doctor": serializer.instance.referring_doctor_id,
        }
        patient = serializer.save()
        log_audit(
            actor=self.request.user,
            action="UPDATE_PATIENT",
            model_name="Patient",
            object_id=patient.patient_id,
            summary=f"Updated patient {patient.patient_id}.",
            previous_values=prev,
            new_values={
                "full_name": patient.full_name,
                "department": patient.department_id,
                "referring_doctor": patient.referring_doctor_id,
            },
            request=self.request,
        )

    def destroy(self, request, *args, **kwargs):
        return Response(
            {"detail": "Clinical patient records cannot be permanently deleted."},
            status=status.HTTP_405_METHOD_NOT_ALLOWED,
        )

