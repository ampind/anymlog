#!/usr/bin/env bash
# ==============================================================================
# AnyMlog 一键安装与升级脚本
# 官方地址：https://anymlog.com/install.sh
#
# 用法：
#   安装：curl -fsSL https://anymlog.com/install.sh | bash
#   升级：curl -fsSL https://anymlog.com/install.sh | bash -s -- --update
#   参数：--dir <目录>   指定安装目录（默认 /opt/anymlog）
#         --domain <域名> 指定博客域名（非交互自动配置 Caddy HTTPS）
#         --image <镜像> 指定镜像地址（默认 ghcr.io/ampind/anymlog:latest）
#         --port <端口>  指定本地映射端口（默认 4321）
#         --update       仅拉取最新镜像并热重启（保留 data/ 与 .env）
# ==============================================================================

set -euo pipefail

INSTALL_DIR="${ANYMLOG_DIR:-/opt/anymlog}"
IMAGE="${ANYMLOG_IMAGE:-ghcr.io/ampind/anymlog:latest}"
APP_PORT="${ANYMLOG_PORT:-4321}"
CLI_DOMAIN="${ANYMLOG_DOMAIN:-}"
MODE="install"

# --- 颜色输出 ---
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m'

info()  { printf "${CYAN}[AnyMlog]${NC} %s\n" "$*"; }
ok()    { printf "${GREEN}[  OK  ]${NC} %s\n" "$*"; }
warn()  { printf "${YELLOW}[ WARN ]${NC} %s\n" "$*"; }
err()   { printf "${RED}[ERROR ]${NC} %s\n" "$*" >&2; }

# --- 参数解析 ---
while [[ $# -gt 0 ]]; do
  case "$1" in
    --update)
      MODE="update"
      shift
      ;;
    --dir)
      INSTALL_DIR="${2:?--dir 需要指定目录路径}"
      shift 2
      ;;
    --domain)
      CLI_DOMAIN="${2:?--domain 需要指定域名}"
      shift 2
      ;;
    --image)
      IMAGE="${2:?--image 需要指定镜像地址}"
      shift 2
      ;;
    --port)
      APP_PORT="${2:?--port 需要指定端口号}"
      shift 2
      ;;
    -h|--help)
      sed -n '2,14p' "$0"
      exit 0
      ;;
    *)
      err "未知参数: $1"
      exit 1
      ;;
  esac
done

# 支持 curl | bash 场景下从 /dev/tty 读取交互输入
prompt_read() {
  local prompt_msg="$1"
  local default_val="${2:-}"
  local reply=""
  if [[ -r /dev/tty ]]; then
    printf "%s" "$prompt_msg" >/dev/tty
    IFS= read -r reply </dev/tty || true
  fi
  if [[ -z "$reply" ]]; then
    reply="$default_val"
  fi
  printf "%s" "$reply"
}

gen_hex32() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 32
  elif [[ -r /dev/urandom ]]; then
    od -An -N32 -tx1 /dev/urandom | tr -d ' \n'
  else
    err "系统缺少 openssl 且无法读取 /dev/urandom，无法生成安全密钥"
    exit 1
  fi
}

check_port_in_use() {
  local p="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -tln 2>/dev/null | grep -qE "[:.]${p}[[:space:]]"
    return $?
  elif command -v netstat >/dev/null 2>&1; then
    netstat -tln 2>/dev/null | grep -qE "[:.]${p}[[:space:]]"
    return $?
  fi
  return 1
}

ensure_docker() {
  if ! command -v docker >/dev/null 2>&1; then
    warn "未检测到 Docker。"
    local ans
    ans="$(prompt_read "是否自动安装官方 Docker？[Y/n]: " "Y")"
    if [[ "$ans" =~ ^[Nn]$ ]]; then
      err "请先手动安装 Docker 后重新运行本脚本。"
      exit 1
    fi
    info "正在安装 Docker..."
    curl -fsSL https://get.docker.com | sh
    if command -v systemctl >/dev/null 2>&1; then
      systemctl enable --now docker || true
    fi
  fi

  if ! docker compose version >/dev/null 2>&1; then
    err "当前 Docker 未安装 Compose v2 插件（docker compose）。请升级 Docker 或安装 docker-compose-plugin。"
    exit 1
  fi
  ok "Docker 与 Docker Compose 就绪（$(docker --version | awk '{print $3}' | tr -d ',')）"
}

detect_proxy_env() {
  DETECTED_PROXY=""
  DOCKER_PROXY_DETECTED="0"
  PORTS_80_443_BUSY="0"

  if docker ps --format '{{.Names}} {{.Image}}' 2>/dev/null | grep -qiE 'nginx-proxy-manager|jc21/nginx-proxy-manager'; then
    DETECTED_PROXY="Nginx Proxy Manager (Docker)"
    DOCKER_PROXY_DETECTED="1"
  elif docker ps --format '{{.Names}} {{.Image}}' 2>/dev/null | grep -qiE '\bcaddy\b'; then
    DETECTED_PROXY="Caddy (Docker)"
    DOCKER_PROXY_DETECTED="1"
  elif docker ps --format '{{.Names}} {{.Image}}' 2>/dev/null | grep -qiE '\btraefik\b'; then
    DETECTED_PROXY="Traefik (Docker)"
    DOCKER_PROXY_DETECTED="1"
  elif docker ps --format '{{.Names}} {{.Image}}' 2>/dev/null | grep -qiE '\bnginx\b'; then
    DETECTED_PROXY="Nginx (Docker)"
    DOCKER_PROXY_DETECTED="1"
  elif command -v nginx >/dev/null 2>&1 && pgrep -x nginx >/dev/null 2>&1; then
    DETECTED_PROXY="Nginx (宿主机)"
  elif command -v caddy >/dev/null 2>&1 && pgrep -x caddy >/dev/null 2>&1; then
    DETECTED_PROXY="Caddy (宿主机)"
  fi

  if check_port_in_use 80 || check_port_in_use 443; then
    PORTS_80_443_BUSY="1"
  fi
}

detect_docker_bridge_ip() {
  local gw=""
  gw="$(docker network inspect bridge --format '{{(index .IPAM.Config 0).Gateway}}' 2>/dev/null || true)"
  if [[ -n "$gw" ]]; then
    printf "%s" "$gw"
  else
    printf "172.17.0.1"
  fi
}

run_update() {
  info "开始零侵入升级 AnyMlog（目录：${INSTALL_DIR}）..."
  if [[ ! -f "${INSTALL_DIR}/docker-compose.yml" ]]; then
    err "未在 ${INSTALL_DIR} 找到 docker-compose.yml，请确认安装目录或使用 --dir 指定。"
    exit 1
  fi
  ensure_docker
  cd "$INSTALL_DIR"
  info "正在拉取最新镜像..."
  docker compose pull
  info "正在热重启容器（保留 data/ 与 .env）..."
  docker compose up -d --remove-orphans
  ok "AnyMlog 升级完成！"
  docker compose ps
  exit 0
}

write_env_if_missing() {
  local env_file="${INSTALL_DIR}/.env"
  if [[ -f "$env_file" ]]; then
    ok "检测到已有 .env 配置，保持现有密钥不变。"
    return
  fi

  local master_key guest_secret admin_secret
  master_key="$(gen_hex32)"
  guest_secret="$(gen_hex32)"
  admin_secret="$(gen_hex32)"

  cat > "$env_file" <<EOF
# AnyMlog 自动生成的安全密钥（请妥善备份 MASTER_KEY，切勿泄露）
ANYMLOG_IMAGE=${IMAGE}
TZ=Asia/Shanghai
MASTER_KEY=${master_key}
GUEST_COOKIE_SECRET=${guest_secret}
ADMIN_COOKIE_SECRET=${admin_secret}
EOF
  chmod 600 "$env_file"
  ok "已生成强随机加密密钥并写入 ${env_file}（权限 600）"
}

write_compose_standalone() {
  local bind_host="$1"
  local port="$2"
  cat > "${INSTALL_DIR}/docker-compose.yml" <<EOF
services:
  anymlog:
    image: \${ANYMLOG_IMAGE:-${IMAGE}}
    container_name: anymlog-web
    restart: unless-stopped
    ports:
      - "${bind_host}:${port}:4321"
    environment:
      - NODE_ENV=production
      - HOST=0.0.0.0
      - PORT=4321
      - TZ=\${TZ:-Asia/Shanghai}
      - DATA_DIR=/app/data
      - MASTER_KEY=\${MASTER_KEY}
      - GUEST_COOKIE_SECRET=\${GUEST_COOKIE_SECRET}
      - ADMIN_COOKIE_SECRET=\${ADMIN_COOKIE_SECRET}
    volumes:
      - ./data:/app/data
    logging:
      driver: "json-file"
      options:
        max-size: "20m"
        max-file: "3"
EOF
}

write_compose_with_caddy() {
  local domain="$1"
  cat > "${INSTALL_DIR}/Caddyfile" <<EOF
${domain} {
    encode gzip zstd
    reverse_proxy anymlog:4321
}
EOF

  cat > "${INSTALL_DIR}/docker-compose.yml" <<EOF
services:
  anymlog:
    image: \${ANYMLOG_IMAGE:-${IMAGE}}
    container_name: anymlog-web
    restart: unless-stopped
    expose:
      - "4321"
    environment:
      - NODE_ENV=production
      - HOST=0.0.0.0
      - PORT=4321
      - TZ=\${TZ:-Asia/Shanghai}
      - DATA_DIR=/app/data
      - PUBLIC_SITE_URL=https://${domain}
      - MASTER_KEY=\${MASTER_KEY}
      - GUEST_COOKIE_SECRET=\${GUEST_COOKIE_SECRET}
      - ADMIN_COOKIE_SECRET=\${ADMIN_COOKIE_SECRET}
    volumes:
      - ./data:/app/data
    logging:
      driver: "json-file"
      options:
        max-size: "20m"
        max-file: "3"

  caddy:
    image: caddy:2-alpine
    container_name: anymlog-caddy
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
      - "443:443/udp"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - ./caddy_data:/data
      - ./caddy_config:/config
    depends_on:
      - anymlog
    logging:
      driver: "json-file"
      options:
        max-size: "10m"
        max-file: "3"
EOF
}

main() {
  printf "\n${BOLD}${GREEN}=== AnyMlog 一键部署脚本 ===${NC}\n"
  printf "AI 驱动写作的轻博客，对话即成文，数据自动备份至自有云盘。\n\n"

  if [[ "$MODE" == "update" ]]; then
    run_update
  fi

  if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
    warn "当前非 root 用户，如写入 ${INSTALL_DIR} 或调用 docker 报权限错误，请使用 sudo 或 --dir 指定可写目录。"
  fi

  ensure_docker
  mkdir -p "${INSTALL_DIR}/data"
  write_env_if_missing
  detect_proxy_env

  local use_caddy="0"
  local user_domain=""
  local bind_host="127.0.0.1"

  if [[ -n "$DETECTED_PROXY" || "$PORTS_80_443_BUSY" == "1" ]]; then
    if [[ -n "$DETECTED_PROXY" ]]; then
      info "检测到现有反向代理：${BOLD}${DETECTED_PROXY}${NC}（零侵入模式，不占用 80/443 端口）"
    else
      info "检测到 80/443 端口已被其他服务占用（零侵入模式，仅绑定本地端口）"
    fi

    if [[ "$DOCKER_PROXY_DETECTED" == "1" ]]; then
      bind_host="$(detect_docker_bridge_ip)"
    else
      bind_host="127.0.0.1"
    fi

    if check_port_in_use "$APP_PORT"; then
      warn "端口 ${APP_PORT} 似乎已被占用。"
      APP_PORT="$(prompt_read "请输入新的监听端口（默认 4322）: " "4322")"
    fi

    write_compose_standalone "$bind_host" "$APP_PORT"
  else
    info "检测到 80/443 端口空闲（干净服务器环境）。"
    if [[ -n "$CLI_DOMAIN" ]]; then
      user_domain="${CLI_DOMAIN#https://}"
      user_domain="${user_domain#http://}"
      user_domain="${user_domain%%/*}"
      if [[ -n "$user_domain" ]]; then
        info "已指定域名 ${BOLD}${user_domain}${NC}，自动配置 Caddy 反向代理并签发 HTTPS 免费证书。"
        use_caddy="1"
        write_compose_with_caddy "$user_domain"
      else
        write_compose_standalone "$bind_host" "$APP_PORT"
      fi
    else
      printf "  1) 自动配置 Caddy 反向代理并签发 HTTPS 免费证书（推荐，需已将域名 A 记录解析到本机）\n"
      printf "  2) 仅监听本地端口 127.0.0.1:%s（稍后自行配置反向代理）\n" "$APP_PORT"
      local choice
      choice="$(prompt_read "请选择部署方式 [1/2，默认 1]: " "1")"
      if [[ "$choice" == "1" ]]; then
        user_domain="$(prompt_read "请输入你的博客域名（例如 blog.example.com）: " "")"
        user_domain="${user_domain#https://}"
        user_domain="${user_domain#http://}"
        user_domain="${user_domain%%/*}"
        if [[ -n "$user_domain" ]]; then
          use_caddy="1"
          write_compose_with_caddy "$user_domain"
        else
          warn "未填写域名，已回退为仅监听本地端口 127.0.0.1:${APP_PORT}。"
          write_compose_standalone "$bind_host" "$APP_PORT"
        fi
      else
        write_compose_standalone "$bind_host" "$APP_PORT"
      fi
    fi
  fi

  cd "$INSTALL_DIR"
  info "正在拉取镜像 ${IMAGE} 并启动服务..."
  docker compose pull
  docker compose up -d

  printf "\n${GREEN}${BOLD}🎉 AnyMlog 启动成功！${NC}\n"
  printf "安装目录：${BOLD}%s${NC}\n" "$INSTALL_DIR"
  printf "数据目录：${BOLD}%s/data${NC}\n" "$INSTALL_DIR"
  printf "日后升级：${CYAN}curl -fsSL https://anymlog.com/install.sh | bash -s -- --update${NC}\n\n"

  if [[ "$use_caddy" == "1" ]]; then
    printf "下一步：请直接在浏览器打开 ${BOLD}${GREEN}https://%s/setup${NC} 完成 3 步站点初始化。\n" "$user_domain"
    printf "（若证书仍在签发，请等待 10~30 秒后刷新页面。）\n\n"
  else
    printf "下一步：请在你的反向代理（如 %s）中新增一条转发规则：\n" "${DETECTED_PROXY:-Nginx / NPM / Caddy}"
    printf "  - 目标地址：${BOLD}http://%s:%s${NC}\n" "$bind_host" "$APP_PORT"
    printf "  - 开启 HTTPS（推荐开启 WebSockets / HTTP2）\n"
    printf "配置完成后，在浏览器打开 ${BOLD}${GREEN}https://你的域名/setup${NC} 即可完成 3 步初始化！\n\n"
  fi
}

main "$@"
