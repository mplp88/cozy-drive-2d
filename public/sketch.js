/* =========================================
   COZY DRIVE
   Prototype 0.1
   ========================================= */

// -----------------------------------------
// CONFIGURATION
// -----------------------------------------

const CONFIG = {
  fps: 60,

  road: {
    width: 340,
    shoulderWidth: 24,
    sampleStep: 20,

    minCurveLength: 700,
    maxCurveLength: 1400,

    maxCurvature: 0.00045,
    curveSmoothness: 0.015,
    maxHeading: 0.45,
  },

  car: {
    x: 0,
    y: 500,
    verticalPosition: 0.7,

    width: 32,
    height: 58,

    maxSpeed: 120,
    acceleration: 35,
    braking: 75,

    reverseSpeed: 20,

    steeringSpeed: 95,
    steeringFriction: 4,

    lateralGrip: 3.5,
  },
};

const SPEED_PRESETS = {
  1: 40,
  2: 60,
  3: 80,
  4: 120,
  5: 150,
  6: 180,
};

// -----------------------------------------
// GLOBAL STATE
// -----------------------------------------

let road;
let car;
let scenery;
let bgMusic;
let engineSound;

let cameraDistance = 0;

let lastFrameTime = 0;
let deltaTime = 0;

let cameraAngle = 0;
let distanceTravelledKm = 0;

let isPaused = false;
let showHelp = true;

let musicStarted = false;
let musicEnabled = true;

let engineStarted = true;
let currentEngineRate = 1;

const keys = {
  up: false,
  down: false,
  left: false,
  right: false,
};

// -----------------------------------------
// ROAD GENERATOR
// -----------------------------------------

class RoadGenerator {
  constructor() {
    this.points = [];

    this.currentX = 0;
    this.currentY = -1200;

    this.heading = 0;
    this.curvature = 0;
    this.targetCurvature = 0;

    this.curveRemaining = 0;

    this.generateInitialRoad();
  }

  generateInitialRoad() {
    while (this.currentY < 2400) {
      this.generateNextPoint();
    }
  }

  generateNextPoint() {
    const step = CONFIG.road.sampleStep;

    // Decide when to generate a new curve.
    if (this.curveRemaining <= 0) {
      this.targetCurvature = random(
        -CONFIG.road.maxCurvature,
        CONFIG.road.maxCurvature,
      );

      this.curveRemaining = random(
        CONFIG.road.minCurveLength,
        CONFIG.road.maxCurveLength,
      );
    }

    // Smoothly transition between curvatures.
    this.curvature = lerp(
      this.curvature,
      this.targetCurvature,
      CONFIG.road.curveSmoothness,
    );

    this.curveRemaining -= step;

    // Update road direction.
    this.heading += this.curvature * step;

    this.heading = constrain(
      this.heading,
      -CONFIG.road.maxHeading,
      CONFIG.road.maxHeading,
    );

    // Calculate next position.
    this.currentX += sin(this.heading) * step;
    this.currentY += cos(this.heading) * step;

    this.points.push({
      x: this.currentX,
      y: this.currentY,
      heading: this.heading,
    });
  }

  update() {
    // Always keep enough road ahead of the camera.
    const requiredDistance = cameraDistance + 2500;

    while (this.points[this.points.length - 1].y < requiredDistance) {
      this.generateNextPoint();
    }

    // Remove points far behind the player.
    while (this.points.length > 2 && this.points[1].y < cameraDistance - 1000) {
      this.points.shift();
    }
  }

  getCenterAt(worldY) {
    for (let i = 0; i < this.points.length - 1; i++) {
      const a = this.points[i];
      const b = this.points[i + 1];

      if (worldY >= a.y && worldY <= b.y) {
        const t = (worldY - a.y) / (b.y - a.y);

        return lerp(a.x, b.x, t);
      }
    }

    // Before the first point.
    if (worldY < this.points[0].y) {
      return this.points[0].x;
    }

    // After the last point.
    return this.points[this.points.length - 1].x;
  }

  getAngleAt(distance) {
    const index = this.points.findIndex((point) => point.y >= distance);

    if (index <= 0) return 0;

    const previous = this.points[index - 1];
    const next = this.points[index];

    return Math.atan2(next.x - previous.x, next.y - previous.y);
  }

  draw() {
    const ctx = drawingContext;

    const roadWidth = CONFIG.road.width;
    const shoulderWidth = CONFIG.road.shoulderWidth;

    const cameraX = this.getCenterAt(cameraDistance);

    // Select points visible on screen.
    const visiblePoints = this.points.filter((point) => {
      const screenY = CONFIG.car.y - (point.y - cameraDistance);

      return screenY >= -1500 && screenY <= height + 1500;
    });

    if (visiblePoints.length < 2) return;

    const left = [];
    const right = [];
    const shoulderLeft = [];
    const shoulderRight = [];

    for (const point of visiblePoints) {
      const screenX = width / 2 + point.x - cameraX;

      const screenY = CONFIG.car.y - (point.y - cameraDistance);

      left.push({
        x: screenX - roadWidth / 2,
        y: screenY,
      });

      right.push({
        x: screenX + roadWidth / 2,
        y: screenY,
      });

      shoulderLeft.push({
        x: screenX - roadWidth / 2 - shoulderWidth,
        y: screenY,
      });

      shoulderRight.push({
        x: screenX + roadWidth / 2 + shoulderWidth,
        y: screenY,
      });
    }

    ctx.save();

    // Shoulders.
    ctx.fillStyle = '#c5c3ad';
    this.drawRoadPolygon(ctx, shoulderLeft, shoulderRight);

    // Asphalt.
    ctx.fillStyle = '#444a50';
    this.drawRoadPolygon(ctx, left, right);

    // Road edges.
    ctx.strokeStyle = '#e4e0cc';
    ctx.lineWidth = 3;
    ctx.setLineDash([]);

    this.drawRoadLine(ctx, left);
    this.drawRoadLine(ctx, right);

    // Center dashed line.
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 3;
    ctx.setLineDash([20, 22]);

    ctx.beginPath();

    visiblePoints.forEach((point, index) => {
      const x = width / 2 + point.x - cameraX;
      const y = CONFIG.car.y - (point.y - cameraDistance);

      if (index === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    });

    ctx.stroke();

    ctx.restore();
  }

  drawRoadPolygon(ctx, left, right) {
    ctx.beginPath();

    left.forEach((point, index) => {
      if (index === 0) {
        ctx.moveTo(point.x, point.y);
      } else {
        ctx.lineTo(point.x, point.y);
      }
    });

    for (let i = right.length - 1; i >= 0; i--) {
      ctx.lineTo(right[i].x, right[i].y);
    }

    ctx.closePath();
    ctx.fill();
  }

  drawRoadLine(ctx, points) {
    ctx.beginPath();

    points.forEach((point, index) => {
      if (index === 0) {
        ctx.moveTo(point.x, point.y);
      } else {
        ctx.lineTo(point.x, point.y);
      }
    });

    ctx.stroke();
  }
}

class SceneryGenerator {
  constructor() {
    this.trees = [];
    this.nextSpawnDistance = cameraDistance + 100;
  }

  update() {
    // Generate scenery ahead of the player.
    const requiredDistance = cameraDistance + 1800;

    while (this.nextSpawnDistance < requiredDistance) {
      this.generateGroup(this.nextSpawnDistance);

      // Distance between groups.
      this.nextSpawnDistance += random(180, 420);
    }

    // Remove scenery far behind the player.
    this.trees = this.trees.filter((tree) => tree.y > cameraDistance - 500);
  }

  generateGroup(worldY) {
    // Some road sections have no trees.
    if (random() < 0.2) return;

    // Choose which side of the road gets trees.
    const sides = random() < 0.5 ? [-1] : [1];

    // Occasionally generate trees on both sides.
    if (random() < 0.3) {
      sides.push(-sides[0]);
    }

    // Minimum distance from the road center.
    const roadEdge = CONFIG.road.width / 2 + CONFIG.road.shoulderWidth;

    // Vegetation layers adapt to the screen width.
    const layers = [
      {
        name: 'near',
        chance: 0.85,
        minDistance: roadEdge + 35,
        maxDistance: roadEdge + 110,
        minSize: 24,
        maxSize: 38,
        minCount: 1,
        maxCount: 4,
        spacing: [30, 50],
      },
      {
        name: 'middle',
        chance: 0.65,
        minDistance: roadEdge + 130,
        maxDistance: roadEdge + Math.max(180, width * 0.22),
        minSize: 16,
        maxSize: 28,
        minCount: 2,
        maxCount: 5,
        spacing: [25, 45],
      },
      {
        name: 'far',
        chance: 0.45,
        minDistance: roadEdge + Math.max(220, width * 0.24),
        maxDistance: roadEdge + Math.max(300, width * 0.48),
        minSize: 11,
        maxSize: 20,
        minCount: 3,
        maxCount: 7,
        spacing: [18, 35],
      },
    ];

    for (const side of sides) {
      for (const layer of layers) {
        if (random() > layer.chance) continue;

        const count = floor(random(layer.minCount, layer.maxCount + 1));

        for (let i = 0; i < count; i++) {
          const treeY = worldY + i * random(...layer.spacing);

          const roadCenter = road.getCenterAt(treeY);
          const roadAngle = road.getAngleAt(treeY);

          const distanceFromRoad = random(layer.minDistance, layer.maxDistance);

          const offsetX = side * distanceFromRoad * Math.cos(roadAngle);

          const offsetY = -side * distanceFromRoad * Math.sin(roadAngle);

          this.trees.push({
            x: roadCenter + offsetX,
            y: treeY + offsetY,
            size: random(layer.minSize, layer.maxSize),
            layer: layer.name,
            color: random() < 0.5 ? '#276b3d' : '#347d46',
          });
        }
      }
    }
  }

  draw() {
    const cameraX = road.getCenterAt(cameraDistance);

    // Draw distant trees first, then middle and near trees.
    const layers = ['far', 'middle', 'near'];

    for (const layer of layers) {
      for (const tree of this.trees) {
        if (tree.layer !== layer) continue;

        const screenX = width / 2 + tree.x - cameraX;
        const screenY = CONFIG.car.y - (tree.y - cameraDistance);

        if (
          screenY < -350 ||
          screenY > height + 350 ||
          screenX < -100 ||
          screenX > width + 100
        ) {
          continue;
        }

        push();

        translate(screenX, screenY);
        rotate(cameraAngle);

        this.drawTree(0, 0, tree);

        pop();
      }
    }
  }

  drawTree(x, y, tree) {
    const size = tree.size;

    push();

    translate(x, y);

    // Shadow.
    noStroke();
    fill(0, 0, 0, 35);
    ellipse(3, 5, size * 0.9, size * 0.45);

    // Trunk.
    fill('#79502f');
    rectMode(CENTER);
    rect(0, size * 0.25, size * 0.22, size * 0.45);

    // Pine leaves.
    fill(tree.color);
    triangle(0, -size * 0.65, -size * 0.5, size * 0.3, size * 0.5, size * 0.3);

    pop();
  }
}

// -----------------------------------------
// CAR
// -----------------------------------------

class Car {
  constructor() {
    this.x = 0;

    this.speed = 0;
    this.speedLimit = 60;
    this.effectiveSpeedLimit = 60 / 1.5;
    this.steering = 0;
    this.lateralVelocity = 0;

    this.roll = 0;
    this.heading = 0;
  }

  update(dt) {
    const config = CONFIG.car;

    // Acceleration and braking.
    if (engineStarted && keys.up) {
      this.speed += config.acceleration * dt;
    }

    if (keys.down) {
      if (this.speed > 0) {
        // Brake while moving forward.
        this.speed -= config.braking * dt;
      } else if (engineStarted) {
        // Reverse only when the engine is on.
        this.speed -= config.acceleration * 0.5 * dt;
      }
    }

    // Natural deceleration when there is no effective input.
    const isAccelerating =
      engineStarted && (keys.up || (keys.down && this.speed <= 0));

    const isBraking = keys.down && this.speed > 0;

    if (!isAccelerating && !isBraking) {
      this.speed *= Math.pow(0.985, dt * 60);
    }

    // Smoothly adjust effective speed limit.
    const targetSpeedLimit = this.speedLimit / 1.5;

    this.effectiveSpeedLimit = lerp(
      this.effectiveSpeedLimit,
      targetSpeedLimit,
      1 - Math.exp(-1.5 * dt),
    );

    // Apply speed limits progressively.
    if (this.speed > this.effectiveSpeedLimit) {
      this.speed = Math.max(
        this.effectiveSpeedLimit,
        this.speed - config.braking * dt,
      );
    }

    if (this.speed < -config.reverseSpeed) {
      this.speed = -config.reverseSpeed;
    }

    // Distance travelled in kilometers.
    distanceTravelledKm += (Math.abs(this.speed * 1.5) * dt) / 3600;

    if (abs(this.speed) < 0.1) {
      this.speed = 0;
    }

    // Steering input.
    let steeringInput = 0;

    if (keys.left) steeringInput -= 1;
    if (keys.right) steeringInput += 1;

    // Steering inertia.
    const steeringTarget = steeringInput * config.steeringSpeed;

    this.steering = lerp(
      this.steering,
      steeringTarget,
      1 - Math.exp(-config.steeringFriction * dt),
    );

    // Lateral movement.
    // Visual body roll.
    // Vehicle heading.

    const speedFactor = constrain(abs(this.speed) / CONFIG.car.maxSpeed, 0, 1);
    const steeringFactor = this.steering / CONFIG.car.steeringSpeed;

    this.heading += steeringFactor * 0.9 * speedFactor * dt;

    const targetRoll =
      map(
        this.steering,
        -CONFIG.car.steeringSpeed,
        CONFIG.car.steeringSpeed,
        -0.18,
        0.18,
      ) * speedFactor;

    this.roll = lerp(this.roll, targetRoll, 1 - Math.exp(-7 * dt));

    // Road-relative movement.
    const roadAngle = road.getAngleAt(cameraDistance);

    const forwardSpeed = this.speed * 2.8;

    // Difference between vehicle direction and road direction.
    const targetLateralVelocity =
      forwardSpeed * (Math.tan(this.heading) - Math.tan(roadAngle));

    // Lateral inertia and grip.
    this.lateralVelocity = lerp(
      this.lateralVelocity,
      targetLateralVelocity,
      1 - Math.exp(-config.lateralGrip * dt),
    );

    this.x += this.lateralVelocity * dt;

    // Advance the camera through the world.
    cameraDistance += this.speed * 2.8 * dt;
  }

  updateEngineSound() {
    if (!engineSound || !engineStarted) return;

    const kmh = Math.abs(this.speed) * 1.5;

    const targetRate = map(kmh, 0, 180, 0.85, 1.35, true);

    currentEngineRate = lerp(
      currentEngineRate,
      targetRate,
      1 - Math.exp(-2 * deltaTime),
    );

    engineSound.rate(currentEngineRate);
  }

  draw() {
    push();

    translate(width / 2 + this.x, height * 0.7);

    rotate(cameraAngle + this.roll);

    // Todas las piezas usan el centro del vehículo.
    rectMode(CENTER);

    // Shadow.
    noStroke();
    fill(0, 0, 0, 65);
    rect(3, 5, 37, 63, 9);

    // Wheels.
    fill(22);

    // Front wheels: turn according to steering.
    push();

    const wheelAngle = map(
      this.steering,
      -CONFIG.car.steeringSpeed,
      CONFIG.car.steeringSpeed,
      -0.45,
      0.45,
    );

    translate(-19, -17);
    rotate(wheelAngle);
    rect(0, 0, 7, 17, 3);

    pop();

    push();

    translate(19, -17);
    rotate(wheelAngle);
    rect(0, 0, 7, 17, 3);

    pop();

    // Rear wheels: always straight.
    rect(-19, 17, 7, 17, 3);
    rect(19, 17, 7, 17, 3);

    // Car body.
    fill(220, 65, 75);
    stroke(145, 35, 45);
    strokeWeight(1.5);

    rect(0, 0, CONFIG.car.width, CONFIG.car.height, 8);

    // Windshield.
    noStroke();
    fill(150, 205, 218);

    rect(0, -14, 23, 15, 4);
    rect(0, 13, 22, 9, 3);

    // Headlights.
    fill(255, 240, 175);

    rect(-10, -27, 6, 5, 2);
    rect(10, -27, 6, 5, 2);

    pop();
  }
}

function drawSteeringWheel(car, x, y, radius = 48) {
  push();

  translate(x, y);

  // Background.
  noStroke();
  fill(15, 18, 24, 210);
  circle(0, 0, radius * 2.6);

  // Normalize steering to visual angle.
  const steeringAngle = map(
    car.steering,
    -CONFIG.car.steeringSpeed,
    CONFIG.car.steeringSpeed,
    -1.5,
    1.5,
  );

  push();
  rotate(steeringAngle);

  // Outer ring.
  noFill();
  stroke(35);
  strokeWeight(radius * 0.22);
  circle(0, 0, radius * 1.7);

  // Colored indicator.
  stroke(220, 65, 75);
  strokeWeight(radius * 0.2);
  arc(0, 0, radius * 1.7, radius * 1.7, -HALF_PI - 0.12, -HALF_PI + 0.12);

  // Spokes.
  stroke(110);
  strokeWeight(radius * 0.15);

  line(-radius * 0.7, 0, radius * 0.7, 0);
  line(0, 0, 0, radius * 0.7);

  // Center.
  noStroke();
  fill(55);
  circle(0, 0, radius * 0.5);

  fill(130);
  circle(0, 0, radius * 0.22);

  pop();

  // Label.
  fill(230);
  textAlign(CENTER, CENTER);
  textSize(11);
  text('DIRECCIÓN', 0, radius * 1.45);

  pop();
}

function drawSpeedometer(car, x, y, radius = 65) {
  const maxSpeed = 180;
  const kmh = Math.abs(car.speed) * 1.5;

  const startAngle = radians(135);
  const endAngle = radians(405);

  const needleAngle = map(
    constrain(kmh, 0, maxSpeed),
    0,
    maxSpeed,
    startAngle,
    endAngle,
  );

  push();
  translate(x, y);

  // Background.
  fill(15, 18, 24, 220);
  stroke(80, 88, 102);
  strokeWeight(4);
  circle(0, 0, radius * 2);

  // Speed scale.
  for (let v = 0; v <= maxSpeed; v += 10) {
    const angle = map(v, 0, maxSpeed, startAngle, endAngle);

    const major = v % 30 === 0;
    const inner = major ? radius * 0.72 : radius * 0.8;
    const outer = radius * 0.88;

    stroke(major ? 230 : 180);
    strokeWeight(major ? 2 : 1);

    line(
      cos(angle) * inner,
      sin(angle) * inner,
      cos(angle) * outer,
      sin(angle) * outer,
    );

    if (major) {
      noStroke();
      fill(230);
      textAlign(CENTER, CENTER);
      textSize(10);

      text(v, cos(angle) * radius * 0.55, sin(angle) * radius * 0.55);
    }
  }

  // Gear.
  const gear = car.speed > 0.5 ? 'D' : car.speed < -0.5 ? 'R' : 'N';

  fill(car.speed > 0.5 ? color(110, 231, 183) : color(255, 180, 90));

  noStroke();
  textAlign(CENTER, CENTER);
  textSize(11);
  text(gear, 0, radius * 0.55);

  // Needle.
  push();
  rotate(needleAngle);

  stroke(255, 100, 100);
  strokeWeight(3);
  line(-9, 0, radius * 0.65, 0);

  noStroke();
  fill(255, 100, 100);
  triangle(radius * 0.78, 0, radius * 0.58, -5, radius * 0.58, 5);

  pop();

  // Center cap.
  fill(65);
  circle(0, 0, 13);

  fill(220);
  circle(0, 0, 5);

  pop();

  // Digital speed display, outside the instrument.
  push();

  textAlign(CENTER, CENTER);
  textSize(25);
  textStyle(BOLD);
  fill(245);

  text(`${round(kmh)}`, x, y - radius - 24);

  textStyle(NORMAL);
  textSize(10);
  fill(180);

  text('KM/H', x, y - radius - 7);

  pop();
}

// -----------------------------------------
// INPUT
// -----------------------------------------

function keyPressed() {
  if (SPEED_PRESETS[key]) {
    car.speedLimit = SPEED_PRESETS[key];
  }

  if (key === 'h' || key === 'H') {
    showHelp = !showHelp;
  }

  // Pause / Resume.
  if (key === 'Escape') {
    isPaused = !isPaused;
    return false;
  }

  // Reset vehicle position.
  if (key === 'r' || key === 'R') {
    resetCar();
    return false;
  }

  if (key === 'm' || key === 'M') {
    musicEnabled = !musicEnabled;

    if (bgMusic.isPlaying()) {
      bgMusic.pause();
    } else {
      bgMusic.play();
    }
  }

  if (key === 'e' || key === 'E') {
    engineStarted = !engineStarted;

    if (engineStarted) {
      startEngineSound();
    } else if (engineSound && engineSound.isPlaying()) {
      engineSound.stop();
    }
  }

  startBackgroundMusic();
  startEngineSound();
}

function mousePressed() {
  startBackgroundMusic();
  startEngineSound();
}

// function keyPressed() {
//   if (
//     keyCode === UP_ARROW ||
//     keyCode === DOWN_ARROW ||
//     keyCode === LEFT_ARROW ||
//     keyCode === RIGHT_ARROW
//   ) {
//     return false;
//   }
// }

// function keyReleased() {
//   if (
//     keyCode === UP_ARROW ||
//     keyCode === DOWN_ARROW ||
//     keyCode === LEFT_ARROW ||
//     keyCode === RIGHT_ARROW
//   ) {
//     return false;
//   }
// }

// -----------------------------------------
// GAME SETUP
// -----------------------------------------

async function setup() {
  const canvas = createCanvas(windowWidth, windowHeight);
  canvas.parent('game-container');
  await loadBackgroundMusic();

  pixelDensity(1);
  frameRate(CONFIG.fps);

  road = new RoadGenerator();
  car = new Car();
  scenery = new SceneryGenerator();

  lastFrameTime = millis();
}

// -----------------------------------------
// GAME LOOP
// -----------------------------------------

function draw() {
  const currentTime = millis();

  deltaTime = constrain((currentTime - lastFrameTime) / 1000, 0, 0.05);

  lastFrameTime = currentTime;

  updateInput();

  if (!isPaused) {
    // Update game logic.
    car.update(deltaTime);
    car.updateEngineSound();
    road.update();
    scenery.update();

    // Update camera.
    const targetCameraAngle = car.heading;

    cameraAngle = lerp(
      cameraAngle,
      targetCameraAngle,
      1 - Math.exp(-1.8 * deltaTime),
    );
  }

  // Background.
  background('#78a66a');

  // World camera.
  push();

  translate(width / 2, CONFIG.car.y);
  rotate(-cameraAngle);
  translate(-width / 2, -CONFIG.car.y);

  road.draw();
  car.draw();
  scenery.draw();

  pop();

  // HUD.
  drawHUD();

  drawSteeringWheel(car, 90, height - 100, 42);
  drawSpeedometer(car, width - 95, height - 100, 65);

  if (isPaused) {
    drawPauseOverlay();
  }

  push();

  fill(255);
  textSize(12);
  textAlign(LEFT, TOP);

  pop();
}

// -----------------------------------------
// INPUT STATE
// -----------------------------------------

function updateInput() {
  keys.up = keyIsDown(UP_ARROW) || keyIsDown(87); // W

  keys.down = keyIsDown(DOWN_ARROW) || keyIsDown(83); // S

  keys.left = keyIsDown(LEFT_ARROW) || keyIsDown(65); // A

  keys.right = keyIsDown(RIGHT_ARROW) || keyIsDown(68); // D
}

// -----------------------------------------
// HUD
// -----------------------------------------

function drawHUD() {
  // Distance panel.
  fill(15, 20, 25, 170);
  noStroke();
  rect(20, 20, 180, 55, 10);

  fill(230);
  textAlign(LEFT, TOP);
  textSize(11);
  text('DISTANCIA RECORRIDA', 32, 30);

  textSize(20);
  text(`${distanceTravelledKm.toFixed(2)} km`, 32, 45);

  // Controls and speed presets.
  if (showHelp) {
    fill(15, 20, 25, 170);
    noStroke();
    rect(width - 210, 20, 190, 205, 10);

    fill(230);
    textSize(11);
    textAlign(LEFT, TOP);

    text('W / ↑   Acelerar', width - 198, 31);
    text('S / ↓   Frenar', width - 198, 49);
    text('A / ←   Girar izquierda', width - 198, 67);
    text('D / →   Girar derecha', width - 198, 85);
    text('ESC      Pausar / Continuar', width - 198, 103);
    text('R           Reiniciar posición', width - 198, 121);
    text('1 - 6      Velocidades', width - 198, 139);
    text(`M           Música ${musicEnabled ? 'ON' : 'OFF'}`, width - 198, 155);
    text(`E           Motor ${engineStarted ? 'ON' : 'OFF'}`, width - 198, 173);

    // Speed presets.
    fill(180);
    text('VELOCIDAD MÁXIMA', width - 198, 193);

    fill(110, 231, 183);
    textSize(13);
    text(`${car.speedLimit} km/h`, width - 198, 208);
  }

  // Steering direction indicator.
  if (abs(car.steering) > 1) {
    fill(255, 255, 255, 180);
    textAlign(CENTER, CENTER);
    textSize(20);

    text(car.steering > 0 ? '→' : '←', width / 2, height - 45);
  }
}

function resetCar() {
  // Center the vehicle on the current road.
  car.x = 0;

  // Stop the vehicle.
  car.speed = 0;
  car.steering = 0;
  car.lateralVelocity = 0;

  // Align it with the current road.
  car.heading = road.getAngleAt(cameraDistance);
  cameraAngle = car.heading;

  // Reset visual rotation.
  car.roll = 0;
}

function drawPauseOverlay() {
  push();

  // Darken the screen.
  fill(0, 0, 0, 110);
  noStroke();
  rect(0, 0, width, height);

  // Pause message.
  textAlign(CENTER, CENTER);

  fill(255);
  textSize(38);
  textStyle(BOLD);
  text('PAUSADO', width / 2, height / 2 - 15);

  fill(220);
  textSize(16);
  textStyle(NORMAL);
  text('Presioná ESC para continuar', width / 2, height / 2 + 30);

  pop();
}

function windowResized() {
  resizeCanvas(windowWidth, windowHeight);

  CONFIG.width = windowWidth;
  CONFIG.height = windowHeight;

  CONFIG.car.y = height * 0.7;
}

async function loadBackgroundMusic() {
  try {
    bgMusic = await loadSound('assets/music/lofi-beats-instrumental.mp3');
    engineSound = await loadSound('assets/sounds/engine.mp3');

    console.log('Música cargada correctamente.');
  } catch (error) {
    console.error('Error al cargar la música:', error);
  }
}

async function startBackgroundMusic() {
  if (!bgMusic || musicStarted || !musicEnabled) return;

  await userStartAudio();

  bgMusic.play();
  bgMusic.output.gain.value = 0.25;
  bgMusic.loop();

  musicStarted = true;
}

async function startEngineSound() {
  if (!engineSound || !engineStarted || engineSound.isPlaying()) {
    return;
  }

  await userStartAudio();

  if (!engineStarted || engineSound.isPlaying()) return;

  engineSound.play();
  engineSound.output.gain.value = 0.2;
  engineSound.loop();

  console.log('Motor iniciado:', engineSound.isPlaying());
}

