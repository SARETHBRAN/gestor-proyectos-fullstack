const express = require('express');
const Task = require('../models/Task');
const Project = require('../models/Project');
const auth = require('../middleware/auth');

const router = express.Router();

router.get('/', auth, async (req, res) => {
  try {
    const { projectId, status, assignee } = req.query;
    let filter = {};

    if (projectId) {
      const project = await Project.findOne({
        _id: projectId,
        $or: [
          { manager: req.user.id },
          { team: req.user.id }
        ]
      });

      if (!project) {
        return res.status(404).json({ message: 'Proyecto no encontrado' });
      }
      filter.project = projectId;
    }

    if (status) {
      filter.status = status;
    }

    if (assignee) {
      filter.assignee = assignee;
    }

    // Si no hay filtro de proyecto, mostrar tareas de todos los proyectos accesibles
    if (!projectId) {
      const accessibleProjects = await Project.find({
        $or: [
          { manager: req.user.id },
          { team: req.user.id }
        ]
      }).select('_id');

      filter.project = { $in: accessibleProjects.map(p => p._id) };
    }

    const tasks = await Task.find(filter)
      .populate('project', 'name')
      .populate('assignee', 'name email')
      .populate('createdBy', 'name email')
      .sort({ createdAt: -1 });

    res.json(tasks);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// GET /api/tasks/:id - Obtener tarea por ID
router.get('/:id', auth, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id)
      .populate('project', 'name manager team')
      .populate('assignee', 'name email')
      .populate('createdBy', 'name email');

    if (!task) {
      return res.status(404).json({ message: 'Tarea no encontrada' });
    }

    // Verificar acceso al proyecto
    const project = task.project;
    const hasAccess = project.manager.equals(req.user.id) || 
                      project.team.some(member => member.equals(req.user.id));

    if (!hasAccess) {
      return res.status(403).json({ message: 'Acceso denegado' });
    }

    res.json(task);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// POST /api/tasks - Crear nueva tarea
router.post('/', auth, async (req, res) => {
  try {
    const { project: projectId, ...taskData } = req.body;

    // Verificar acceso al proyecto
    const project = await Project.findOne({
      _id: projectId,
      $or: [
        { manager: req.user.id },
        { team: req.user.id }
      ]
    });

    if (!project) {
      return res.status(404).json({ message: 'Proyecto no encontrado' });
    }

    const task = new Task({
      ...taskData,
      project: projectId,
      createdBy: req.user.id
    });

    const savedTask = await task.save();
    await savedTask.populate('project', 'name')
                   .populate('assignee', 'name email')
                   .populate('createdBy', 'name email');

    res.status(201).json(savedTask);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// PUT /api/tasks/:id - Actualizar tarea
router.put('/:id', auth, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id)
      .populate('project', 'manager team');

    if (!task) {
      return res.status(404).json({ message: 'Tarea no encontrada' });
    }

    // Verificar acceso: manager o asignado de la tarea
    const isManager = task.project.manager.equals(req.user.id);
    const isAssigned = task.assignee && task.assignee.equals(req.user.id);
    const isInTeam = task.project.team.some(member => member.equals(req.user.id));

    if (!isManager && !isAssigned && !isInTeam) {
      return res.status(403).json({ message: 'Acceso denegado' });
    }

    const updatedTask = await Task.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true, runValidators: true }
    )
    .populate('project', 'name')
    .populate('assignee', 'name email')
    .populate('createdBy', 'name email');

    res.json(updatedTask);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
});

// DELETE /api/tasks/:id - Eliminar tarea
router.delete('/:id', auth, async (req, res) => {
  try {
    const task = await Task.findById(req.params.id)
      .populate('project', 'manager');

    if (!task) {
      return res.status(404).json({ message: 'Tarea no encontrada' });
    }

    // Solo el manager del proyecto puede eliminar tareas
    if (!task.project.manager.equals(req.user.id)) {
      return res.status(403).json({ message: 'Solo el manager puede eliminar tareas' });
    }

    await Task.findByIdAndDelete(req.params.id);
    res.json({ message: 'Tarea eliminada correctamente' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;