{{/*
Expand the name of the chart.
*/}}
{{- define "common.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Create a default fully qualified app name.
*/}}
{{- define "common.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}

{{/*
Create chart name and version as used by the chart label.
*/}}
{{- define "common.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Common labels
*/}}
{{- define "common.labels" -}}
helm.sh/chart: {{ include "common.chart" . }}
{{ include "common.selectorLabels" . }}
{{- if .Chart.AppVersion }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- end }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end }}

{{/*
Selector labels
*/}}
{{- define "common.selectorLabels" -}}
app.kubernetes.io/name: {{ include "common.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{/*
Create the name of the service account to use
*/}}
{{- define "common.serviceAccountName" -}}
{{- if .Values.serviceAccount.create }}
{{- default (include "common.fullname" .) .Values.serviceAccount.name }}
{{- else }}
{{- default "default" .Values.serviceAccount.name }}
{{- end }}
{{- end }}

{{/*
Define the image pull policy
*/}}
{{- define "common.image.pullPolicy" -}}
{{- default .Values.global.imagePullPolicy .Values.image.pullPolicy }}
{{- end }}

{{/*
Define the image registry
*/}}
{{- define "common.image.registry" -}}
{{- default .Values.global.imageRegistry .Values.image.registry }}
{{- end }}

{{/*
Define the image tag
*/}}
{{- define "common.image.tag" -}}
{{- default .Chart.AppVersion .Values.image.tag }}
{{- end }}

{{/*
Common security context
*/}}
{{- define "common.securityContext" -}}
{{- if .Values.global.securityContext }}
{{- toYaml .Values.global.securityContext }}
{{- else if .Values.securityContext }}
{{- toYaml .Values.securityContext }}
{{- else }}
runAsNonRoot: true
runAsUser: 1000
fsGroup: 1000
{{- end }}
{{- end }}

{{/*
Common resources
*/}}
{{- define "common.resources" -}}
{{- if .Values.resources }}
{{- toYaml .Values.resources }}
{{- else if .Values.global.resources }}
{{- toYaml .Values.global.resources }}
{{- else }}
limits:
  cpu: 1000m
  memory: 1Gi
requests:
  cpu: 100m
  memory: 128Mi
{{- end }}
{{- end }}

{{/*
Common probes
*/}}
{{- define "common.probes" -}}
{{- if .Values.probes }}
{{- toYaml .Values.probes }}
{{- else }}
livenessProbe:
  httpGet:
    path: /health
    port: 8080
  initialDelaySeconds: 30
  periodSeconds: 10
readinessProbe:
  httpGet:
    path: /ready
    port: 8080
  initialDelaySeconds: 5
  periodSeconds: 5
startupProbe:
  httpGet:
    path: /startup
    port: 8080
  initialDelaySeconds: 10
  periodSeconds: 5
  failureThreshold: 12
{{- end }}
{{- end }}
