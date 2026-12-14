# EmotiMate 统一容器
# 基于已构建的后端镜像，复用 PyTorch 等依赖

FROM emotimate-backend:latest AS backend

# 安装 nginx（如果后端镜像没有的话）
RUN apt-get update && apt-get install -y nginx && rm -rf /var/lib/apt/lists/* || true

# 复制前端构建产物（从已构建的前端镜像）
COPY --from=emotimate-frontend:latest /usr/share/nginx/html /usr/share/nginx/html

# 复制 nginx 配置
COPY EmotiMate/nginx.conf /etc/nginx/conf.d/default.conf

# 暴露端口
EXPOSE 80 8081

# 启动命令
CMD service nginx start && python -m uvicorn main:app --host 0.0.0.0 --port 8081
