# Use an official Node runtime as a parent image
    FROM node:18-slim

    # Install FFmpeg
    RUN apt-get update && \
        apt-get install -y ffmpeg && \
        rm -rf /var/lib/apt/lists/*

    # Set the working directory
    WORKDIR /usr/src/app

    # Copy package.json and install dependencies
    COPY package*.json ./
    RUN npm install

    # Copy the rest of the application code
    COPY . .

    # Expose the port the app runs on
    EXPOSE 3001

    # Define the command to run the app
    CMD [ "node", "server.js" ]
    