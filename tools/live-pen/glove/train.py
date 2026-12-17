from ultralytics import YOLO
m=YOLO('/home/claude/glove/yolov8n.pt') if __import__('os').path.exists('/home/claude/glove/yolov8n.pt') else YOLO('yolov8n.pt')
m.train(data='/home/claude/mason/ds2/data.yaml', imgsz=416, epochs=50, batch=16, workers=2, device='cpu', project='/home/claude/mason/runs', name='glove', exist_ok=True, patience=20, fliplr=0.5, hsv_v=0.5, scale=0.3, mosaic=1.0, plots=False, verbose=False)
